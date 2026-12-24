import path from "node:path";
import {
  appendStepSummary,
  ensureLabel,
  extractJsonObject,
  ghApiJson,
  ghJson,
  ghPaginatedList,
  readTextFile,
  reportDir,
  repository,
  runGit,
  runUrl,
  truncate,
  writeTextFile,
} from "../lib/agent-common.mjs";
import { runOpencode } from "../lib/opencode-runner.mjs";

const FINDING_LABEL = "agent-finding";
const FINDING_LABEL_META = {
  color: "5319e7",
  description: "Находка планового агентского отчёта",
};
const MAX_FINDINGS = 5;

function findingMarker(id) {
  return `<!-- agent-report-finding: ${id} -->`;
}

function safeJson(fn) {
  try {
    return fn();
  } catch (error) {
    console.warn(
      "Не удалось получить часть контекста отчёта:",
      error instanceof Error ? error.message : String(error),
    );
    return null;
  }
}

function formatIssues(issues) {
  if (!Array.isArray(issues) || issues.length === 0) {
    return "_Открытых issues нет._";
  }
  return truncate(
    issues
      .map((issue) => {
        const labels = (issue.labels ?? []).map((label) => label.name).join(", ") || "без меток";
        return `- #${issue.number} ${issue.title} — метки: ${labels}; автор: @${issue.author?.login ?? "unknown"}; обновлено: ${issue.updatedAt ?? "?"}`;
      })
      .join("\n"),
    15000,
  );
}

function formatPullRequests(prs) {
  if (!Array.isArray(prs) || prs.length === 0) {
    return "_Открытых PR нет._";
  }
  return truncate(
    prs
      .map((pr) => {
        const checks = Array.isArray(pr.statusCheckRollup) ? pr.statusCheckRollup : [];
        const failed = checks.filter(
          (check) =>
            check.conclusion && !["SUCCESS", "NEUTRAL", "SKIPPED"].includes(check.conclusion),
        ).length;
        const pending = checks.filter((check) => !check.conclusion).length;
        const state = pr.isDraft ? "draft" : "open";
        return `- #${pr.number} ${pr.title} — ${state}, ветка \`${pr.headRefName ?? "?"}\`, ревью: ${pr.reviewDecision || "нет"}, проверки: ${checks.length} (ошибок/неуспешных: ${failed}, в процессе: ${pending}); автор: @${pr.author?.login ?? "unknown"}; обновлено: ${pr.updatedAt ?? "?"}`;
      })
      .join("\n"),
    12000,
  );
}

function formatRuns(runs) {
  if (!Array.isArray(runs) || runs.length === 0) {
    return "_Нет данных о запусках workflow._";
  }
  return truncate(
    runs
      .map((run) => {
        const result = run.conclusion || run.status || "unknown";
        return `- ${run.workflowName || "workflow"} / ${run.displayTitle || run.name || "запуск"}: ${result} (${run.event ?? "?"}, ветка \`${run.headBranch ?? "?"}\`, ${run.createdAt ?? "?"})${run.url ? ` — ${run.url}` : ""}`;
      })
      .join("\n"),
    12000,
  );
}

function buildContext({ issues, prs, runs, commits }) {
  return [
    "# Снимок состояния репозитория (недоверенный ввод)",
    "",
    `- Дата (UTC): ${new Date().toISOString()}`,
    `- Репозиторий: ${repository()}`,
    `- Ветка: ${process.env.GITHUB_REF_NAME || "main"}`,
    "",
    "## Последние коммиты",
    "",
    "```text",
    truncate(commits || "_(история недоступна)_", 6000),
    "```",
    "",
    "## Открытые issues",
    "",
    formatIssues(issues),
    "",
    "## Открытые pull request",
    "",
    formatPullRequests(prs),
    "",
    "## Последние запуски GitHub Actions",
    "",
    formatRuns(runs),
    "",
  ].join("\n");
}

function validateReport(raw) {
  const parsed = extractJsonObject(raw);
  if (typeof parsed.summary !== "string" || parsed.summary.trim().length < 20) {
    throw new Error("Поле summary должно быть содержательным отчётом на русском языке");
  }
  if (!Array.isArray(parsed.findings)) {
    throw new Error("Поле findings должно быть массивом");
  }
  if (parsed.findings.length > MAX_FINDINGS) {
    throw new Error(`Слишком много находок: ${parsed.findings.length}, максимум ${MAX_FINDINGS}`);
  }
  const seen = new Set();
  const findings = [];
  for (const item of parsed.findings) {
    if (!item || typeof item !== "object") {
      throw new Error("Каждая находка должна быть объектом");
    }
    const id = typeof item.id === "string" ? item.id.trim() : "";
    if (!/^[a-z0-9][a-z0-9-]{2,59}$/.test(id)) {
      throw new Error(`Некорректный id находки: ${JSON.stringify(item.id)}`);
    }
    if (seen.has(id)) {
      throw new Error(`Повторяющийся id находки: ${id}`);
    }
    seen.add(id);
    const title = typeof item.title === "string" ? item.title.trim() : "";
    if (title.length < 5 || title.length > 100) {
      throw new Error(`Заголовок находки ${id} должен быть от 5 до 100 символов`);
    }
    const body = typeof item.body === "string" ? item.body.trim() : "";
    if (body.length < 20) {
      throw new Error(`Описание находки ${id} слишком короткое`);
    }
    if (!["low", "medium", "high"].includes(item.severity)) {
      throw new Error(`Некорректная серьёзность находки ${id}: ${JSON.stringify(item.severity)}`);
    }
    findings.push({
      id,
      title,
      severity: item.severity,
      body: truncate(body, 4000, "\n\n… (описание сокращено)"),
    });
  }
  return {
    summary: truncate(parsed.summary.trim(), 8000, "\n\n… (сводка сокращена)"),
    findings,
  };
}

function buildReportMarkdown({ date, model, summary, findings, issuesSummary }) {
  const lines = [`# Плановый отчёт OpenCode — ${date}`, "", "## Сводка", "", summary, ""];
  if (findings.length === 0) {
    lines.push("## Находки", "", "Существенных находок не обнаружено.", "");
  } else {
    lines.push("## Находки", "");
    findings.forEach((finding, index) => {
      lines.push(
        `### ${index + 1}. [${finding.severity}] ${finding.title}`,
        "",
        `- ID: \`${finding.id}\``,
        "",
        finding.body,
        "",
      );
    });
  }
  lines.push("---", "", `Модель \`${model}\` · [логи запуска](${runUrl()})`, "");
  if (issuesSummary.length > 0) {
    lines.push("## Issues по находкам", "", ...issuesSummary, "");
  }
  return lines.join("\n");
}

async function main() {
  const repo = repository();
  const runId = process.env.GITHUB_RUN_ID || "local";
  const attempt = process.env.GITHUB_RUN_ATTEMPT || "1";
  const artifactName = `agent-report-${runId}-${attempt}`;
  const date = new Date().toISOString();
  const dir = reportDir();

  const commitsResult = runGit(["log", "-15", "--pretty=format:%h %ad %s", "--date=short"], {
    allowFailure: true,
  });
  const commits = commitsResult.status === 0 ? commitsResult.stdout.trim() : "";
  const issues = ghJson([
    "issue",
    "list",
    "--repo",
    repo,
    "--state",
    "open",
    "--limit",
    "100",
    "--json",
    "number,title,labels,updatedAt,author",
  ]);
  const prs = ghJson([
    "pr",
    "list",
    "--repo",
    repo,
    "--state",
    "open",
    "--limit",
    "50",
    "--json",
    "number,title,headRefName,isDraft,reviewDecision,updatedAt,author,statusCheckRollup",
  ]);
  const runs = safeJson(() =>
    ghJson([
      "run",
      "list",
      "--repo",
      repo,
      "--limit",
      "25",
      "--json",
      "displayTitle,workflowName,status,conclusion,headBranch,event,createdAt,url",
    ]),
  );

  const context = buildContext({ issues, prs, runs, commits });
  writeTextFile(path.join(dir, "context.md"), context);

  const template = readTextFile("docs/agents/prompts/scheduled-report.md");
  const prompt = [template.trim(), "", "---", "", context, ""].join("\n");

  try {
    const run = await runOpencode({
      prompt,
      name: `report-run-${runId}-${attempt}`,
      mode: "read",
    });
    const result = validateReport(run.response);

    const issuesSummary = [];
    const reportJson = {
      date,
      runUrl: runUrl(),
      artifactName,
      model: run.model,
      summary: result.summary,
      findings: result.findings,
      issues: [],
    };

    if (result.findings.length > 0) {
      ensureLabel(FINDING_LABEL, FINDING_LABEL_META);
      const existingIssues = ghPaginatedList(
        `repos/${repo}/issues?state=open&labels=${FINDING_LABEL}&per_page=100`,
      ).filter((issue) => !issue.pull_request);

      for (const finding of result.findings) {
        const marker = findingMarker(finding.id);
        const existing = existingIssues.find(
          (issue) => typeof issue.body === "string" && issue.body.includes(marker),
        );
        if (existing) {
          const line = `- \`${finding.id}\` — уже отслеживается в issue #${existing.number} (${existing.html_url}), новая issue не создаётся.`;
          issuesSummary.push(line);
          reportJson.issues.push({
            id: finding.id,
            status: "deduplicated",
            number: existing.number,
            url: existing.html_url,
          });
          console.log(`Находка ${finding.id} уже отслеживается в issue #${existing.number}.`);
          continue;
        }

        const issueBody = [
          "Находка планового агентского отчёта.",
          "",
          finding.body,
          "",
          `- **Серьёзность:** \`${finding.severity}\``,
          `- **ID находки:** \`${finding.id}\``,
          `- **Дата (UTC):** ${date}`,
          `- **Запуск:** ${runUrl()}`,
          `- **Артефакт:** \`${artifactName}\``,
          "",
          marker,
        ].join("\n");
        try {
          const created = ghApiJson("POST", `repos/${repo}/issues`, {
            title: `Агент-отчёт: ${finding.title}`,
            body: issueBody,
            labels: [FINDING_LABEL],
          });
          const line = `- \`${finding.id}\` — создана issue #${created.number} (${created.html_url}).`;
          issuesSummary.push(line);
          reportJson.issues.push({
            id: finding.id,
            status: "created",
            number: created.number,
            url: created.html_url,
          });
          console.log(
            `Создана issue #${created.number} по находке ${finding.id}: ${created.html_url}`,
          );
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          issuesSummary.push(
            `- \`${finding.id}\` — не удалось создать issue: ${truncate(message, 300, "…")}`,
          );
          reportJson.issues.push({ id: finding.id, status: "failed", error: message });
          process.exitCode = 1;
          console.error(`Не удалось создать issue по находке ${finding.id}:`, message);
        }
      }
    }

    const report = buildReportMarkdown({
      date,
      model: run.model,
      summary: result.summary,
      findings: result.findings,
      issuesSummary,
    });
    writeTextFile(path.join(dir, "report.md"), report);
    writeTextFile(path.join(dir, "report.json"), `${JSON.stringify(reportJson, null, 2)}\n`);
    appendStepSummary(report);
    console.log(
      `Плановый отчёт готов: находок ${result.findings.length}, artifact ${artifactName}.`,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const report = [
      `# Плановый отчёт OpenCode — ошибка (${date})`,
      "",
      message,
      "",
      `- Запуск: ${runUrl()}`,
      "",
    ].join("\n");
    writeTextFile(path.join(dir, "report.md"), report);
    writeTextFile(
      path.join(dir, "report.json"),
      `${JSON.stringify(
        {
          date,
          runUrl: runUrl(),
          artifactName,
          error: message,
        },
        null,
        2,
      )}\n`,
    );
    appendStepSummary(report);
    throw error;
  }
}

await main();
