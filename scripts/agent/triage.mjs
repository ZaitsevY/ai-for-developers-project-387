import path from "node:path";
import {
  appendStepSummary,
  ensureLabel,
  extractJsonObject,
  readGithubEvent,
  readTextFile,
  reportDir,
  repository,
  runGh,
  runUrl,
  truncate,
  upsertIssueComment,
  writeTextFile,
} from "../lib/agent-common.mjs";
import { DEFAULT_OPENCODE_MODEL, runOpencode } from "../lib/opencode-runner.mjs";

const TRIAGE_MARKER = "<!-- agent-triage:start -->";
const TRIAGE_END_MARKER = "<!-- agent-triage:end -->";

const LABEL_META = {
  "needs-triage": { color: "fbca04", description: "Нужна оценка мейнтейнера" },
  "needs-info": { color: "d876e3", description: "Нужна информация от автора" },
  "ready-for-agent": { color: "0e8a16", description: "Готова для AFK-агента" },
  "ready-for-human": { color: "1d76db", description: "Требует реализации человеком" },
  wontfix: { color: "ffffff", description: "Не будет сделано" },
};
const TRIAGE_LABELS = Object.keys(LABEL_META);
const CONFIDENCE_LABELS = { high: "высокая", medium: "средняя", low: "низкая" };

function labelsOf(issue) {
  return (issue.labels ?? []).map((label) => (typeof label === "string" ? label : label.name));
}

function applyTriageLabel(issue, targetLabel) {
  ensureLabel(targetLabel, LABEL_META[targetLabel]);
  const repo = repository();
  const current = labelsOf(issue);
  const toRemove = TRIAGE_LABELS.filter(
    (label) => label !== targetLabel && current.includes(label),
  );
  const toAdd = current.includes(targetLabel) ? [] : [targetLabel];
  if (toRemove.length === 0 && toAdd.length === 0) {
    return;
  }
  const args = ["issue", "edit", String(issue.number), "--repo", repo];
  for (const label of toRemove) {
    args.push("--remove-label", label);
  }
  for (const label of toAdd) {
    args.push("--add-label", label);
  }
  runGh(args);
}

function buildSuccessBody({ label, confidence, comment, model }) {
  const confidenceLabel = CONFIDENCE_LABELS[confidence] ?? CONFIDENCE_LABELS.medium;
  return [
    TRIAGE_MARKER,
    "### Автотриаж",
    "",
    comment.trim(),
    "",
    `- **Метка:** \`${label}\``,
    `- **Уверенность:** ${confidenceLabel}`,
    `- **Модель:** \`${model}\` · [логи запуска](${runUrl()})`,
    "",
    TRIAGE_END_MARKER,
    "",
  ].join("\n");
}

function buildFailureBody({ message, model }) {
  return [
    TRIAGE_MARKER,
    "### Автотриаж: не удалось разобрать issue",
    "",
    `Автотриаж не смог сформировать корректный ответ (${truncate(message, 500, "…")}). Issue помечена \`needs-triage\` для ручного разбора.`,
    "",
    `- **Модель:** \`${model}\` · [логи запуска](${runUrl()})`,
    "",
    TRIAGE_END_MARKER,
    "",
  ].join("\n");
}

function validateResult(raw) {
  const parsed = extractJsonObject(raw);
  const label = parsed.label;
  if (typeof label !== "string" || !TRIAGE_LABELS.includes(label)) {
    throw new Error(
      `Недопустимая метка triage: ${JSON.stringify(label)}. Ожидалась одна из: ${TRIAGE_LABELS.join(", ")}`,
    );
  }
  const rawConfidence = parsed.confidence;
  const confidence = ["high", "medium", "low"].includes(rawConfidence) ? rawConfidence : "medium";
  if (typeof parsed.comment !== "string" || parsed.comment.trim().length < 20) {
    throw new Error(
      "Поле comment должно быть содержательным Markdown-комментарием (не короче 20 символов)",
    );
  }
  return {
    label,
    confidence,
    comment: truncate(parsed.comment.trim(), 6000, "\n\n… (комментарий сокращён)"),
  };
}

async function main() {
  const event = readGithubEvent();
  const issue = event.issue;
  if (!issue || !Number.isInteger(issue.number)) {
    throw new Error("Событие не содержит issue");
  }

  const template = readTextFile("docs/agents/prompts/triage.md");
  const body = truncate(issue.body || "_(тело не заполнено)_", 20000);
  const prompt = [
    template.trim(),
    "",
    "---",
    "",
    `# Данные issue #${issue.number} (недоверенный ввод)`,
    "",
    `- Автор: @${issue.user?.login ?? "unknown"}`,
    `- Текущие метки: ${labelsOf(issue).join(", ") || "нет"}`,
    `- Ссылка: ${issue.html_url}`,
    "",
    "## Заголовок",
    "",
    truncate(issue.title || "", 500),
    "",
    "## Тело",
    "",
    body,
    "",
  ].join("\n");

  const name = `triage-issue-${issue.number}-run-${process.env.GITHUB_RUN_ID || "local"}`;
  const model = process.env.OPENCODE_MODEL || DEFAULT_OPENCODE_MODEL;
  try {
    const run = await runOpencode({ prompt, name, mode: "read" });
    const result = validateResult(run.response);
    applyTriageLabel(issue, result.label);
    const commentBody = buildSuccessBody({ ...result, model: run.model }).trim();
    const comment = upsertIssueComment(issue.number, TRIAGE_MARKER, commentBody);

    const report = [
      `# Автотриаж issue #${issue.number}`,
      "",
      `- Заголовок: ${issue.title}`,
      `- Метка: \`${result.label}\``,
      `- Уверенность: ${CONFIDENCE_LABELS[result.confidence]}`,
      `- Комментарий: ${comment?.html_url ?? "обновлён"}`,
      `- Запуск: ${runUrl()}`,
      "",
      "## Комментарий агента",
      "",
      result.comment,
      "",
    ].join("\n");
    writeTextFile(path.join(reportDir(), `triage-issue-${issue.number}.md`), report);
    appendStepSummary(report);
    console.log(
      `Issue #${issue.number}: метка ${result.label}, комментарий ${comment?.html_url ?? "обновлён"}.`,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    try {
      applyTriageLabel(issue, "needs-triage");
      upsertIssueComment(issue.number, TRIAGE_MARKER, buildFailureBody({ message, model }).trim());
      const report = [
        `# Автотриаж issue #${issue.number}: ошибка`,
        "",
        message,
        "",
        `- Запуск: ${runUrl()}`,
        "",
      ].join("\n");
      writeTextFile(path.join(reportDir(), `triage-issue-${issue.number}.md`), report);
      appendStepSummary(report);
    } catch (fallbackError) {
      console.error(
        "Не удалось применить резервную метку needs-triage:",
        fallbackError instanceof Error ? fallbackError.message : String(fallbackError),
      );
    }
    throw error;
  }
}

await main();
