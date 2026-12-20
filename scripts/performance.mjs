import { readdir } from "node:fs/promises";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { openBuiltApp, projectRoot } from "./lib/built-app.mjs";
import { reportFindings } from "./lib/performance-report.mjs";

const THRESHOLD_MS = 500;
const SAMPLES = 30;
const WARMUP = 3;
const TIMEOUT_MS = 10_000;

function pageTarget(key, title, label, path) {
  return { key, title, label, path, accept: "text/html" };
}

function apiTarget(key, title, path) {
  return { key, title, label: path, path, accept: "application/json" };
}

function percentile(sorted, fraction) {
  if (sorted.length === 0) {
    return null;
  }
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(fraction * sorted.length) - 1));
  return sorted[index];
}

function formatMs(value) {
  return value === null ? "—" : value.toFixed(1);
}

async function fetchJson(baseUrl, pathname, init) {
  const response = await fetch(`${baseUrl}${pathname}`, init);
  const text = await response.text();
  if (!response.ok) {
    const method = init?.method ?? "GET";
    throw new Error(`${method} ${pathname} вернул ${response.status}: ${text}`);
  }
  return text ? JSON.parse(text) : null;
}

async function createScenario(baseUrl) {
  const meetingTypes = await fetchJson(baseUrl, "/api/meeting-types", {
    headers: { Accept: "application/json" },
  });
  const meetingType = meetingTypes[0];
  if (!meetingType) {
    throw new Error("В seed нет ни одного типа звонка");
  }

  const availability = await fetchJson(
    baseUrl,
    `/api/meeting-types/${encodeURIComponent(meetingType.id)}/availability`,
    { headers: { Accept: "application/json" } },
  );
  const day = availability.days.find((candidate) => candidate.slots.length > 0);
  const slot = day?.slots[0];
  if (!slot) {
    throw new Error("В окне бронирования нет свободного слота для подготовки проверки");
  }

  const booking = await fetchJson(baseUrl, "/api/bookings", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ meetingTypeId: meetingType.id, start: slot.start }),
  });

  return { meetingType, booking };
}

async function collectFiles(dir, prefix = "") {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      files.push(...(await collectFiles(path.join(dir, entry.name), relative)));
    } else if (entry.isFile()) {
      files.push(relative);
    }
  }
  return files;
}

async function prepareTargets(baseUrl) {
  const indexResponse = await fetch(`${baseUrl}/`, { headers: { Accept: "text/html" } });
  if (!indexResponse.ok) {
    throw new Error(`GET / вернул ${indexResponse.status}`);
  }
  const indexHtml = await indexResponse.text();
  if (!indexHtml.includes('id="root"')) {
    throw new Error("index.html не содержит корневой узел SPA");
  }

  const distDir = path.join(projectRoot, "apps/web/dist");
  const staticFiles = (await collectFiles(distDir)).filter((file) => file !== "index.html");
  if (staticFiles.length === 0) {
    throw new Error("В сборке web не найдено статических файлов");
  }

  const { meetingType, booking } = await createScenario(baseUrl);
  const meetingTypePath = `/api/meeting-types/${encodeURIComponent(meetingType.id)}`;
  const bookingPath = `/api/bookings/${encodeURIComponent(booking.id)}`;

  const pages = [
    pageTarget("page:home", "Главная страница", "/", "/"),
    pageTarget(
      "page:booking",
      "Страница бронирования (/book/:meetingTypeId)",
      "/book/:meetingTypeId",
      `/book/${encodeURIComponent(meetingType.id)}`,
    ),
    pageTarget(
      "page:booking-result",
      "Страница созданной записи (/booking/:bookingId)",
      "/booking/:bookingId",
      `/booking/${encodeURIComponent(booking.id)}`,
    ),
    pageTarget("page:owner", "Кабинет организатора (/owner)", "/owner", "/owner"),
  ];

  const api = [
    apiTarget("api:health", "API: проверка состояния", "/api/health"),
    apiTarget("api:owner", "API: организатор", "/api/owner"),
    apiTarget("api:meeting-types", "API: список типов звонков", "/api/meeting-types"),
    apiTarget("api:meeting-type", "API: тип звонка", meetingTypePath),
    apiTarget("api:availability", "API: доступность", `${meetingTypePath}/availability`),
    apiTarget("api:booking", "API: запись", bookingPath),
    apiTarget("api:upcoming", "API: предстоящие записи", "/api/owner/bookings/upcoming"),
  ];

  const assets = staticFiles.sort().map((file) => {
    const stableFile = file.replace(/-[A-Za-z0-9_-]{8}(\.[A-Za-z0-9]+)$/, "$1");
    const assetPath = `/${file}`;
    return {
      key: `asset:${stableFile}`,
      title: `Статика: ${assetPath}`,
      label: assetPath,
      path: assetPath,
      accept: "*/*",
    };
  });

  return [...pages, ...api, ...assets];
}

async function measureTarget(baseUrl, target) {
  const url = `${baseUrl}${target.path}`;
  const headers = { Accept: target.accept, "Cache-Control": "no-cache" };

  for (let index = 0; index < WARMUP; index += 1) {
    try {
      const response = await fetch(url, {
        headers,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      await response.arrayBuffer();
    } catch {
      // Прогрев не влияет на оценку: ошибки и задержки считаются на основной выборке.
    }
  }

  const durations = [];
  const errors = [];

  for (let index = 0; index < SAMPLES; index += 1) {
    const startedAt = performance.now();
    try {
      const response = await fetch(url, {
        headers,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      await response.arrayBuffer();
      const elapsed = performance.now() - startedAt;
      if (response.status !== 200) {
        errors.push(`HTTP ${response.status}`);
      } else {
        durations.push(elapsed);
      }
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
  }

  durations.sort((left, right) => left - right);
  const stats = {
    p50: percentile(durations, 0.5),
    p95: percentile(durations, 0.95),
    max: durations.length > 0 ? durations[durations.length - 1] : null,
    errors,
  };
  const degraded = errors.length > 0 || stats.p95 === null || stats.p95 > THRESHOLD_MS;

  return { target, stats, degraded };
}

const server = await openBuiltApp("performance");
try {
  const { baseUrl } = server;
  console.log(`Проверка скорости отклика на ${baseUrl}\n`);

  const targets = await prepareTargets(baseUrl);
  const results = [];
  for (const target of targets) {
    const result = await measureTarget(baseUrl, target);
    results.push(result);
    const marker = result.degraded ? "ДЕГРАДАЦИЯ" : "В НОРМЕ";
    console.log(
      `${marker.padEnd(10)} ${target.label}: p50=${formatMs(result.stats.p50)} мс, p95=${formatMs(result.stats.p95)} мс, max=${formatMs(result.stats.max)} мс, ошибок=${result.stats.errors.length}`,
    );
  }

  const findings = results.filter((result) => result.degraded);
  reportFindings(findings, { thresholdMs: THRESHOLD_MS, samples: SAMPLES });

  if (findings.length > 0) {
    console.error(`\nОбнаружена деградация скорости отклика: ${findings.length}.`);
    process.exitCode = 1;
  } else {
    console.log("\nСкорость отклика в пределах порога.");
  }
} finally {
  await server.close();
}
