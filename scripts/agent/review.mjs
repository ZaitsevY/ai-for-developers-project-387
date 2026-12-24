import path from "node:path";
import {
  appendStepSummary,
  extractJsonObject,
  ghApiJson,
  ghJson,
  ghPaginatedList,
  parseUnifiedDiff,
  readGithubEvent,
  readTextFile,
  reportDir,
  repository,
  runGh,
  runGit,
  runUrl,
  truncate,
  upsertIssueComment,
  writeTextFile,
} from "../lib/agent-common.mjs";
import { runOpencode } from "../lib/opencode-runner.mjs";

const MAX_DIFF_CHARS = 60_000;
const MAX_INLINE_COMMENTS = 10;

function reviewMarker(headSha) {
  return `<!-- agent-review: ${headSha} -->`;
}

function reviewErrorMarker(headSha) {
  return `<!-- agent-review-error: ${headSha} -->`;
}

function hasExistingReview(number, headSha, repo) {
  const marker = reviewMarker(headSha);
  const reviews = ghPaginatedList(`repos/${repo}/pulls/${number}/reviews?per_page=100`);
  return reviews.some((review) => typeof review.body === "string" && review.body.includes(marker));
}

function formatChangedFiles(files) {
  const lines = files.map(
    (file) => `- ${file.status} \`${file.filename}\` (+${file.additions}/-${file.deletions})`,
  );
  return truncate(lines.join("\n") || "_нет данных_", 8000);
}

function validateReview(raw, validLines) {
  const parsed = extractJsonObject(raw);
  if (parsed.verdict !== "ok" && parsed.verdict !== "issues") {
    throw new Error(
      `Поле verdict должно быть "ok" или "issues", получено: ${JSON.stringify(parsed.verdict)}`,
    );
  }
  if (typeof parsed.summary !== "string" || parsed.summary.trim().length < 10) {
    throw new Error("Поле summary должно быть содержательным Markdown-отчётом");
  }
  if (!Array.isArray(parsed.comments)) {
    throw new Error("Поле comments должно быть массивом");
  }

  const inline = [];
  const overflow = [];
  const seen = new Set();
  for (const item of parsed.comments.slice(0, 20)) {
    if (!item || typeof item !== "object") {
      continue;
    }
    const commentPath = typeof item.path === "string" ? item.path.replace(/^\.\//, "").trim() : "";
    const line = Number.isInteger(item.line) ? item.line : null;
    const body = typeof item.body === "string" ? item.body.trim() : "";
    if (!commentPath || !body) {
      continue;
    }
    const key = `${commentPath}:${line ?? "?"}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    const safePath =
      !commentPath.startsWith("/") &&
      !commentPath.split("/").includes("..") &&
      validLines.has(commentPath);
    const validLine = safePath && line !== null && validLines.get(commentPath).has(line);
    const entry = {
      path: commentPath,
      line,
      body: truncate(body, 2000, "…"),
    };
    if (validLine && inline.length < MAX_INLINE_COMMENTS) {
      inline.push({ ...entry, side: "RIGHT" });
    } else {
      overflow.push(entry);
    }
  }

  return {
    verdict: parsed.verdict,
    summary: truncate(parsed.summary.trim(), 8000, "\n\n… (отчёт сокращён)"),
    inline,
    overflow,
  };
}

function buildReviewBody({ headSha, model, result }) {
  const hasComments = result.inline.length + result.overflow.length > 0;
  const verdictText =
    result.verdict === "ok" && !hasComments
      ? "замечаний нет"
      : `есть замечания${hasComments ? ` (${result.inline.length + result.overflow.length})` : ""}`;
  const parts = [
    reviewMarker(headSha),
    "## Авторевью OpenCode",
    "",
    `**Вердикт:** ${verdictText}`,
    "",
    result.summary,
    "",
  ];
  if (result.overflow.length > 0) {
    parts.push("### Замечания вне inline-diff", "");
    for (const comment of result.overflow) {
      parts.push(`- \`${comment.path}:${comment.line ?? "?"}\` — ${comment.body}`);
    }
    parts.push("");
  }
  parts.push(
    "---",
    `Модель \`${model}\` · [логи запуска](${runUrl()}) · commit \`${headSha}\``,
    "",
  );
  return parts.join("\n");
}

function submitReview({ number, repo, headSha, body, inline }) {
  const payload = {
    commit_id: headSha,
    body,
    event: "COMMENT",
  };
  if (inline.length > 0) {
    payload.comments = inline;
  }
  try {
    return ghApiJson("POST", `repos/${repo}/pulls/${number}/reviews`, payload);
  } catch (error) {
    if (inline.length === 0) {
      throw error;
    }
    console.warn(
      "Не удалось прикрепить inline-замечания, публикую их в теле ревью:",
      error instanceof Error ? error.message : String(error),
    );
    const fallbackBody = [
      body.trim(),
      "",
      "### Замечания к строкам diff",
      "",
      ...inline.map((comment) => `- \`${comment.path}:${comment.line}\` — ${comment.body}`),
      "",
    ].join("\n");
    return ghApiJson("POST", `repos/${repo}/pulls/${number}/reviews`, {
      commit_id: headSha,
      body: fallbackBody,
      event: "COMMENT",
    });
  }
}

async function main() {
  const repo = repository();
  const event = readGithubEvent();
  const number = Number(process.env.PR_NUMBER || event.pull_request?.number);
  const headSha = process.env.PR_HEAD_SHA || event.pull_request?.head?.sha;
  if (!Number.isInteger(number) || !headSha) {
    throw new Error("Не удалось определить номер PR или head SHA");
  }
  const prWindow = process.env.PR_WORKSPACE;
  if (!prWindow) {
    throw new Error(
      "Не задана переменная PR_WORKSPACE с каталогом checkout PR (доверенные скрипты остаются в корне).",
    );
  }
  const workDir = path.resolve(prWindow);
  const actualHead = runGit(["rev-parse", "HEAD"], { cwd: workDir }).stdout.trim();
  if (actualHead !== headSha) {
    throw new Error(
      `Checkout PR в ${workDir} указывает на ${actualHead}, а ожидался head SHA ${headSha}.`,
    );
  }

  const pr = ghJson(["api", `repos/${repo}/pulls/${number}`]);
  if (!pr) {
    throw new Error(`Не удалось получить PR #${number}`);
  }
  if (pr.state !== "open") {
    console.log(`PR #${number} в состоянии ${pr.state}; авторевью пропущено.`);
    return;
  }
  if (pr.head?.sha !== headSha) {
    console.log(
      `PR #${number}: head изменился (${headSha} → ${pr.head?.sha}); устаревшее ревью пропущено.`,
    );
    return;
  }
  if (pr.head?.repo?.full_name !== repo) {
    console.log(`PR #${number} пришёл из fork; авторевью пропущено.`);
    return;
  }
  if (hasExistingReview(number, headSha, repo)) {
    console.log(`PR #${number} уже имеет ревью для commit ${headSha}; повтор пропущен.`);
    return;
  }

  const diffResult = runGh(["pr", "diff", String(number), "--repo", repo]);
  const fullDiff = diffResult.stdout || "";
  const validLines = parseUnifiedDiff(fullDiff);
  const files = ghPaginatedList(`repos/${repo}/pulls/${number}/files?per_page=100`);

  const template = readTextFile("docs/agents/prompts/review.md");
  const prompt = [
    template.trim(),
    "",
    "---",
    "",
    `# Данные PR #${number} (недоверенный ввод)`,
    "",
    `- Заголовок: ${truncate(pr.title || "", 500)}`,
    `- Автор: @${pr.user?.login ?? "unknown"}`,
    `- Ветки: \`${pr.head?.ref}\` → \`${pr.base?.ref}\``,
    `- Base SHA: \`${pr.base?.sha}\`, head SHA: \`${headSha}\``,
    `- Ссылка: ${pr.html_url}`,
    "",
    "## Описание PR",
    "",
    truncate(pr.body || "_(описание не заполнено)_", 8000),
    "",
    "## Изменённые файлы",
    "",
    formatChangedFiles(files),
    "",
    "## Diff",
    "",
    "```diff",
    truncate(
      fullDiff.trim(),
      MAX_DIFF_CHARS,
      "\n… (diff сокращён; открой файлы в репозитории для полного контекста)",
    ),
    "```",
    "",
  ].join("\n");

  const name = `review-pr-${number}-${headSha.slice(0, 12)}-run-${process.env.GITHUB_RUN_ID || "local"}`;
  try {
    const run = await runOpencode({ prompt, name, mode: "read", workDir });
    const result = validateReview(run.response, validLines);
    const body = buildReviewBody({ headSha, model: run.model, result });
    submitReview({
      number,
      repo,
      headSha,
      body,
      inline: result.inline,
    });

    const report = [
      `# Авторевью PR #${number}`,
      "",
      `- Head SHA: \`${headSha}\``,
      `- Вердикт: ${result.verdict}`,
      `- Inline-замечаний: ${result.inline.length}, вне diff: ${result.overflow.length}`,
      `- Запуск: ${runUrl()}`,
      "",
      body,
      "",
    ].join("\n");
    writeTextFile(path.join(reportDir(), `review-pr-${number}.md`), report);
    appendStepSummary(report);
    console.log(
      `PR #${number}: авторевью опубликовано (verdict=${result.verdict}, inline=${result.inline.length}, overflow=${result.overflow.length}).`,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const report = [
      `# Авторевью PR #${number}: ошибка`,
      "",
      `- Head SHA: \`${headSha}\``,
      `- Ошибка: ${message}`,
      `- Запуск: ${runUrl()}`,
      "",
    ].join("\n");
    writeTextFile(path.join(reportDir(), `review-pr-${number}.md`), report);
    appendStepSummary(report);
    try {
      upsertIssueComment(
        number,
        reviewErrorMarker(headSha),
        [
          reviewErrorMarker(headSha),
          "Авторевью OpenCode не смогло завершиться.",
          "",
          `- **Commit:** \`${headSha}\``,
          `- **Причина:** ${truncate(message, 500, "…")}`,
          `- **Логи:** ${runUrl()}`,
        ].join("\n"),
      );
    } catch (commentError) {
      console.warn(
        "Не удалось опубликовать комментарий об ошибке авторевью:",
        commentError instanceof Error ? commentError.message : String(commentError),
      );
    }
    throw error;
  }
}

await main();
