import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { openBuiltApp, projectRoot } from "./lib/built-app.mjs";

const MAIN_TOPIC = "Обсудить проект";

function formatMoscowTime(value) {
  const parts = new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Europe/Moscow",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date(value));
  const pick = (type) => parts.find((part) => part.type === type)?.value;
  return `${pick("hour")}:${pick("minute")}`;
}

function resolveHeadSha() {
  const provided = process.env.BROWSER_ARTIFACT_SHA?.trim();
  if (provided) {
    return provided;
  }

  try {
    return execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: projectRoot,
      encoding: "utf8",
    }).trim();
  } catch {
    return "unknown";
  }
}

function resolveArtifactDir() {
  const configured = process.env.BROWSER_ARTIFACT_DIR?.trim();
  return configured ? path.resolve(configured) : path.join(projectRoot, "browser-artifacts");
}

const artifactDir = resolveArtifactDir();
const headSha = resolveHeadSha();
const summary = {
  headSha,
  generatedAt: new Date().toISOString(),
  environment: process.env.GITHUB_ACTIONS === "true" ? "github-actions" : "local",
  status: "failed",
  scenarios: [],
};

async function writeSummary() {
  await writeFile(
    path.join(artifactDir, "summary.json"),
    `${JSON.stringify(summary, null, 2)}\n`,
    "utf8",
  );

  const lines = [
    "# Браузерный E2E-артефакт",
    "",
    `- **Head SHA:** \`${headSha}\``,
    `- **Окружение:** ${summary.environment}`,
    `- **Время:** ${summary.generatedAt}`,
    `- **Итог:** ${summary.status}`,
    "",
  ];

  if (summary.error) {
    lines.push("## Ошибка запуска", "", "```text", summary.error, "```", "");
  }

  for (const scenario of summary.scenarios) {
    lines.push(
      `## Сценарий \`${scenario.name}\` — ${scenario.status}`,
      "",
      `- **Trace:** \`${scenario.trace}\``,
      `- **Скриншоты:** ${scenario.screenshots.map((file) => `\`${file}\``).join(", ") || "нет"}`,
    );
    if (scenario.error) {
      lines.push(`- **Ошибка:** ${scenario.error}`);
    }
    if (scenario.details) {
      lines.push(`- **Детали:** \`${JSON.stringify(scenario.details)}\``);
    }
    lines.push("");
  }

  await writeFile(path.join(artifactDir, "summary.md"), lines.join("\n"), "utf8");
}

let browser;
let server;
let allPassed = false;

await rm(artifactDir, { recursive: true, force: true });
await mkdir(artifactDir, { recursive: true });

try {
  server = await openBuiltApp("browser");
  const baseUrl = server.baseUrl;
  console.log(`Браузерный E2E-сценарий на ${baseUrl}`);
  console.log(`Head SHA артефакта: ${headSha}`);
  console.log(`Каталог артефактов: ${artifactDir}\n`);

  browser = await chromium.launch({ headless: true });

  async function runScenario(name, fn) {
    const scenarioDir = path.join(artifactDir, name);
    await mkdir(scenarioDir, { recursive: true });

    const result = {
      name,
      status: "failed",
      trace: `${name}/trace.zip`,
      screenshots: [],
    };
    summary.scenarios.push(result);

    const context = await browser.newContext({
      locale: "ru-RU",
      timezoneId: "UTC",
    });
    await context.tracing.start({ screenshots: true, snapshots: true, sources: true });
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);

    async function screenshot(label) {
      const relativePath = `${name}/${label}.png`;
      await page.screenshot({
        path: path.join(artifactDir, relativePath),
        fullPage: true,
      });
      result.screenshots.push(relativePath);
    }

    try {
      const details = await fn(page, screenshot);
      if (details) {
        result.details = details;
      }
      result.status = "passed";
      console.log(`✓ Сценарий «${name}» пройден`);
    } catch (error) {
      result.error = error instanceof Error ? error.message : String(error);
      console.error(`✗ Сценарий «${name}» провален: ${result.error}`);
      await screenshot("failure").catch(() => {});
    } finally {
      await context.tracing.stop({ path: path.join(artifactDir, result.trace) }).catch(() => {});
      await context.close().catch(() => {});
    }

    return result.status === "passed";
  }

  async function openBookingPage(page) {
    await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
    await page
      .getByRole("heading", { level: 1, name: "Выберите тип звонка и удобное время" })
      .waitFor();

    await page.getByRole("link", { name: "Выбрать время" }).first().click();
    await page.waitForURL(/\/book\/[^/]+$/);

    const meetingTypeId = decodeURIComponent(new URL(page.url()).pathname.split("/").pop());
    const availabilityResponse = await fetch(
      `${baseUrl}/api/meeting-types/${encodeURIComponent(meetingTypeId)}/availability`,
    );
    assert.ok(availabilityResponse.ok, `availability ответил ${availabilityResponse.status}`);
    const availability = await availabilityResponse.json();
    const availableDay = availability.days.find((day) => day.slots.length > 0);
    assert.ok(availableDay, "в календаре нет свободных слотов");

    const slotGrid = page.getByRole("group", { name: "Свободные слоты" });
    await slotGrid.waitFor();

    const meetingTypeHeading = page.locator("main h1").first();
    await meetingTypeHeading.waitFor();
    const meetingTypeTitle = (await meetingTypeHeading.textContent())?.trim();
    assert.ok(meetingTypeTitle, "на экране записи нет названия типа звонка");

    return {
      availability,
      meetingTypeTitle,
      slotGrid,
      selectedSlot: availableDay.slots[0],
    };
  }

  const mainPassed = await runScenario("main", async (page, screenshot) => {
    const { meetingTypeTitle, slotGrid, selectedSlot } = await openBookingPage(page);
    const startTime = formatMoscowTime(selectedSlot.start);
    const expectedRange = `${startTime}–${formatMoscowTime(selectedSlot.end)}`;

    const firstSlot = slotGrid.getByRole("button").first();
    const slotStartLabel = (await firstSlot.locator("span").nth(0).textContent())?.trim();
    const slotEndLabel = (await firstSlot.locator("span").nth(1).textContent())?.trim();
    assert.equal(slotStartLabel, startTime, "время начала слота не совпало с МСК");
    assert.equal(
      slotEndLabel,
      `до ${formatMoscowTime(selectedSlot.end)}`,
      "время конца слота не совпало с МСК",
    );

    await page.getByLabel("Тема звонка").fill(MAIN_TOPIC);
    await firstSlot.click();
    await screenshot("01-form");

    await page.getByRole("button", { name: "Подтвердить запись" }).click();
    await page.waitForURL(/\/booking\/bk-[^/]+$/);
    await page.getByRole("heading", { level: 1, name: "Вы записаны!" }).waitFor();
    await page.getByText(`Запись «${meetingTypeTitle}» создана.`).waitFor();
    await page.getByText(expectedRange, { exact: false }).first().waitFor();
    await page.getByText(MAIN_TOPIC, { exact: true }).waitFor();
    await screenshot("02-result");

    const bookingId = new URL(page.url()).pathname.split("/").pop();
    assert.ok(bookingId?.startsWith("bk-"), "не удалось определить id созданной записи");
    console.log(
      `✓ Гость подтвердил запись ${bookingId} на «${meetingTypeTitle}» (${startTime} МСК) с темой «${MAIN_TOPIC}»`,
    );

    await page.locator("main").getByRole("link", { name: "Кабинет организатора" }).first().click();
    await page.waitForURL(/\/owner$/);
    await page.getByRole("tab", { name: "Предстоящие" }).waitFor();

    const ownerBooking = page
      .locator("main li")
      .filter({ hasText: meetingTypeTitle })
      .filter({ hasText: expectedRange })
      .filter({ hasText: `Тема: ${MAIN_TOPIC}` });
    await ownerBooking.first().waitFor();
    const ownerBookingText = (await ownerBooking.first().textContent()) ?? "";
    assert.match(ownerBookingText, /МСК/, "в записи организатора не указано московское время");
    assert.ok(
      ownerBookingText.includes(expectedRange),
      "время записи у организатора не совпало с МСК",
    );
    assert.ok(
      ownerBookingText.includes(`Тема: ${MAIN_TOPIC}`),
      "в записи организатора не видна тема звонка",
    );
    await screenshot("03-owner");
    console.log(`✓ Запись ${bookingId} с темой видна организатору в предстоящих`);

    return {
      bookingId,
      meetingTypeTitle,
      topic: MAIN_TOPIC,
      startTime,
    };
  });

  const neighborPassed = await runScenario("neighbor-too-long-topic", async (page, screenshot) => {
    const { slotGrid } = await openBookingPage(page);
    const bookingRequests = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (request.method() === "POST" && url.pathname === "/api/bookings") {
        bookingRequests.push(url.pathname);
      }
    });

    await slotGrid.getByRole("button").first().click();
    const topicInput = page.getByLabel("Тема звонка");
    const confirm = page.getByRole("button", { name: "Подтвердить запись" });
    assert.equal(await confirm.isEnabled(), true, "подтверждение недоступно после выбора слота");

    await topicInput.fill("😀".repeat(201));
    await page.getByText("Не больше 200 символов").waitFor();
    assert.equal(
      await confirm.isDisabled(),
      true,
      "слишком длинная тема не заблокировала отправку",
    );
    await screenshot("01-too-long");
    assert.equal(
      bookingRequests.length,
      0,
      "POST /api/bookings отправлен при слишком длинной теме",
    );
    console.log("✓ 201 эмодзи в теме показывает ошибку и блокирует подтверждение");

    await topicInput.fill("😀".repeat(101));
    await page.getByText("Не больше 200 символов").waitFor({ state: "detached" });
    assert.equal(
      await confirm.isEnabled(),
      true,
      "после сокращения темы подтверждение не вернулось",
    );
    await screenshot("02-restored");
    assert.equal(bookingRequests.length, 0, "POST /api/bookings отправлен без подтверждения");
    console.log("✓ 101 эмодзи в теме убирает ошибку и снова разрешает подтверждение");

    return {
      blockedTopic: "201 эмодзи",
      acceptedTopic: "101 эмодзи",
      postRequests: bookingRequests.length,
    };
  });

  allPassed = mainPassed && neighborPassed;
  if (allPassed) {
    console.log("\nБраузерные E2E-сценарии пройдены.");
  } else {
    console.error("\nБраузерные E2E-сценарии провалены.");
  }
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  summary.error = message;
  console.error("Браузерные E2E-сценарии провалены.");
  console.error(message);
} finally {
  await browser?.close();
  await server?.close();
  summary.status = allPassed ? "passed" : "failed";
  await writeSummary();
}

if (!allPassed) {
  process.exitCode = 1;
}
