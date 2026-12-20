import { spawnSync } from "node:child_process";

function runGh(args, env) {
  const result = spawnSync("gh", args, { encoding: "utf8", env });
  if (result.error) {
    return { ok: false, error: result.error.message };
  }
  if (result.status !== 0) {
    const error = (result.stderr || `gh завершился с кодом ${result.status}`).trim();
    return { ok: false, error };
  }
  return { ok: true, stdout: result.stdout.trim() };
}

function ensureLabel(env) {
  const list = runGh(
    ["label", "list", "--search", "performance", "--json", "name", "--limit", "1000"],
    env,
  );
  if (!list.ok) {
    console.error("Не удалось проверить метку performance:", list.error);
    return false;
  }

  let labels;
  try {
    labels = JSON.parse(list.stdout);
  } catch (error) {
    console.error(
      "Не удалось разобрать список меток:",
      error instanceof Error ? error.message : String(error),
    );
    return false;
  }

  if (labels.some((label) => label.name === "performance")) {
    return true;
  }

  const created = runGh(
    [
      "label",
      "create",
      "performance",
      "--color",
      "D93F0B",
      "--description",
      "Деградация скорости отклика страниц",
    ],
    env,
  );
  if (!created.ok) {
    console.error("Не удалось создать метку performance:", created.error);
    return false;
  }
  return true;
}

function listTrackedIssues(env) {
  const result = runGh(
    [
      "api",
      "--paginate",
      "--slurp",
      "repos/{owner}/{repo}/issues?state=open&labels=performance&per_page=100",
    ],
    env,
  );
  if (!result.ok) {
    console.error("Не удалось получить открытые issues:", result.error);
    return null;
  }
  if (!result.stdout) {
    return [];
  }

  try {
    const pages = JSON.parse(result.stdout);
    return pages.flat().filter((issue) => !issue.pull_request);
  } catch (error) {
    console.error(
      "Не удалось разобрать список issues:",
      error instanceof Error ? error.message : String(error),
    );
    return null;
  }
}

function formatMs(value) {
  return value === null ? "—" : value.toFixed(1);
}

function buildIssueTitle(finding, thresholdMs) {
  const { target, stats } = finding;
  if (stats.errors.length > 0) {
    return `Скорость отклика: ${target.title} — ошибки при проверке (${stats.errors.length})`;
  }
  return `Скорость отклика: ${target.title} — p95 ${formatMs(stats.p95)} мс (порог ${thresholdMs} мс)`;
}

function buildIssueBody(finding, marker, thresholdMs, samples) {
  const { target, stats } = finding;
  const server = process.env.GITHUB_SERVER_URL;
  const repository = process.env.GITHUB_REPOSITORY;
  const runId = process.env.GITHUB_RUN_ID;
  const runUrl =
    server && repository && runId ? `${server}/${repository}/actions/runs/${runId}` : null;
  const lines = [
    "Автоматическая проверка скорости отклика обнаружила деградацию.",
    "",
    `- Маршрут: \`GET ${target.label}\` (${target.title})`,
    `- p50: ${formatMs(stats.p50)} мс`,
    `- p95: **${formatMs(stats.p95)} мс** при пороге ${thresholdMs} мс`,
    `- max: ${formatMs(stats.max)} мс`,
    `- Выборка: ${samples} запросов, ошибок: ${stats.errors.length}`,
  ];
  if (stats.errors.length > 0) {
    const example = stats.errors[0].replaceAll("`", "'").slice(0, 300);
    lines.push(`- Пример ошибки: \`${example}\``);
  }
  lines.push(
    runUrl ? `- Запуск: [${runUrl}](${runUrl})` : "- Запуск: локальный",
    `- Время проверки (UTC): ${new Date().toISOString()}`,
    "",
    marker,
  );
  return lines.join("\n");
}

export function reportFindings(findings, { thresholdMs, samples }) {
  const issueLinks = new Map();
  if (findings.length === 0) {
    return issueLinks;
  }

  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  if (!token) {
    console.warn("GH_TOKEN не задан: issues не создаются, отчёт только в логе.");
    return issueLinks;
  }

  const env = { ...process.env, GH_TOKEN: token, GH_PROMPT_DISABLED: "1" };

  if (!ensureLabel(env)) {
    process.exitCode = 1;
    return issueLinks;
  }

  const existingIssues = listTrackedIssues(env);
  if (existingIssues === null) {
    process.exitCode = 1;
    return issueLinks;
  }

  for (const finding of findings) {
    const marker = `<!-- performance-check: ${finding.target.key} -->`;
    const existing = existingIssues.find(
      (issue) => typeof issue.body === "string" && issue.body.includes(marker),
    );
    if (existing) {
      issueLinks.set(finding.target.key, {
        number: existing.number,
        url: null,
        created: false,
      });
      console.log(
        `Находка ${finding.target.key} уже отслеживается в issue #${existing.number}, новая issue не создаётся.`,
      );
      continue;
    }

    const created = runGh(
      [
        "issue",
        "create",
        "--title",
        buildIssueTitle(finding, thresholdMs),
        "--body",
        buildIssueBody(finding, marker, thresholdMs, samples),
        "--label",
        "performance",
      ],
      env,
    );
    if (!created.ok) {
      console.error(`Не удалось создать issue для ${finding.target.key}:`, created.error);
      process.exitCode = 1;
      continue;
    }

    const issueUrl = created.stdout;
    const issueNumber = Number(issueUrl.match(/\/(\d+)$/)?.[1]);
    if (Number.isInteger(issueNumber)) {
      issueLinks.set(finding.target.key, { number: issueNumber, url: issueUrl, created: true });
      console.log(`Создана issue #${issueNumber} для ${finding.target.key}: ${issueUrl}`);
    } else {
      console.log(`Issue для ${finding.target.key} создана: ${issueUrl}`);
    }
  }

  return issueLinks;
}
