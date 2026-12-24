import path from "node:path";
import {
  appendFooter,
  extractJsonObject,
  ghApiJson,
  ghJson,
  ghPaginatedList,
  parseAgentCommand,
  parseFixRequest,
  postIssueComment,
  readGithubEvent,
  readTextFile,
  repository,
  runGh,
  runGit,
  runUrl,
  truncate,
} from "../lib/agent-common.mjs";
import { runOpencode } from "../lib/opencode-runner.mjs";

const TRUSTED_ASSOCIATIONS = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);
const CONVENTIONAL_COMMIT =
  /^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\([a-z0-9-]+\))?!?: .+/;

function gitAuthEnv(token) {
  const basic = Buffer.from(`x-access-token:${token}`).toString("base64");
  return {
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: "http.https://github.com/.extraheader",
    GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${basic}`,
  };
}

function agentGhEnv(token) {
  return { GH_TOKEN: token };
}

function formatLabels(item) {
  return (item.labels ?? [])
    .map((label) => (typeof label === "string" ? label : label.name))
    .filter(Boolean)
    .join(", ");
}

function formatRecentComments(comments) {
  if (comments.length === 0) {
    return "_Комментариев нет._";
  }
  return comments
    .map(
      (comment) =>
        `### @${comment.user?.login ?? "unknown"} (${comment.created_at ?? "?"})\n\n${truncate(comment.body || "", 1500)}`,
    )
    .join("\n\n");
}

function issueContext(issue, comments) {
  return [
    `# Issue #${issue.number} (недоверенный ввод)`,
    "",
    `- Заголовок: ${issue.title}`,
    `- Автор: @${issue.user?.login ?? "unknown"}`,
    `- Метки: ${formatLabels(issue) || "нет"}`,
    `- Ссылка: ${issue.html_url}`,
    "",
    "## Описание",
    "",
    truncate(issue.body || "_(описание не заполнено)_", 12000),
    "",
    "## Последние комментарии",
    "",
    formatRecentComments(comments),
    "",
  ].join("\n");
}

function prContext(pr, comments, files, diff) {
  const fileLines = files
    .map((file) => `- ${file.status} \`${file.filename}\` (+${file.additions}/-${file.deletions})`)
    .join("\n");
  return [
    `# PR #${pr.number} (недоверенный ввод)`,
    "",
    `- Заголовок: ${pr.title}`,
    `- Автор: @${pr.user?.login ?? "unknown"}`,
    `- Ветки: \`${pr.head?.ref}\` → \`${pr.base?.ref}\``,
    `- Base SHA: \`${pr.base?.sha}\`, head SHA: \`${pr.head?.sha}\``,
    `- Ссылка: ${pr.html_url}`,
    "",
    "## Описание",
    "",
    truncate(pr.body || "_(описание не заполнено)_", 10000),
    "",
    "## Изменённые файлы",
    "",
    truncate(fileLines || "_нет данных_", 6000),
    "",
    "## Diff",
    "",
    "```diff",
    truncate(diff.trim(), 40000, "\n… (diff сокращён; открой файлы в рабочем каталоге)"),
    "```",
    "",
    "## Последние комментарии",
    "",
    formatRecentComments(comments),
    "",
  ].join("\n");
}

function reviewCommentContext(comment) {
  return [
    "## Комментарий к строке PR (недоверенный ввод)",
    "",
    `- Файл: \`${comment.path ?? "?"}\``,
    `- Строка: ${comment.line ?? comment.original_line ?? "?"}`,
    `- Автор: @${comment.user?.login ?? "unknown"}`,
    `- Ссылка: ${comment.html_url ?? "—"}`,
    "",
    "### Текст комментария",
    "",
    truncate(comment.body || "", 4000),
    "",
    "### Diff-хунок",
    "",
    "```diff",
    truncate(comment.diff_hunk || "", 6000, "\n… (хунок сокращён)"),
    "```",
    "",
  ].join("\n");
}

function footer(model) {
  return `---\n<sub>OpenCode · модель \`${model}\` · [логи запуска](${runUrl()})</sub>`;
}

function postResponse({ repo, isReview, prNumber, issueNumber, rootCommentId, body }) {
  if (isReview && rootCommentId) {
    try {
      const response = ghApiJson(
        "POST",
        `repos/${repo}/pulls/${prNumber}/comments/${rootCommentId}/replies`,
        { body },
      );
      return response?.html_url ?? "ветка ревью";
    } catch (error) {
      console.warn(
        "Не удалось ответить в ветке review-комментария, публикую общий комментарий PR:",
        error instanceof Error ? error.message : String(error),
      );
    }
  }
  const response = postIssueComment(issueNumber, body);
  return response?.html_url ?? "комментарий опубликован";
}

function withIssueReference(message, reference) {
  let subject = message.trim().replace(/\.$/, "");
  const suffix = ` (#${reference})`;
  if (subject.includes(`#${reference}`)) {
    return subject;
  }
  if (subject.length + suffix.length > 72) {
    subject = `${subject.slice(0, 72 - suffix.length - 3).trimEnd()}...`;
  }
  return `${subject}${suffix}`;
}

function parseFixResult(raw) {
  let parsed;
  try {
    parsed = extractJsonObject(raw);
  } catch {
    parsed = null;
  }
  const summary = truncate(
    parsed && typeof parsed.summary === "string" && parsed.summary.trim()
      ? parsed.summary.trim()
      : raw.trim(),
    8000,
    "\n\n… (описание сокращено)",
  );
  let commitMessage =
    parsed && typeof parsed.commitMessage === "string" ? parsed.commitMessage.trim() : "";
  if (!CONVENTIONAL_COMMIT.test(commitMessage) || commitMessage.length > 120) {
    commitMessage = "";
  }
  return { summary, commitMessage };
}

function buildPrBody({ issueNumber, summary, actor, reviewComment, commentUrl, repo }) {
  const commandLine = reviewComment
    ? `комментарий к строке \`${reviewComment.path}:${reviewComment.line ?? reviewComment.original_line ?? "?"}\` в PR`
    : "команда в issue";
  return [
    "## Summary",
    "",
    summary,
    "",
    "## Связи с задачей",
    "",
    `- **Исходный issue:** #${issueNumber}`,
    "- **Спецификация (`to-spec`):** не требуется — правка по задаче в issue.",
    "- **Тикеты (`to-tickets`):** не требуются.",
    `- **Согласование человеком (ссылка на комментарий):** [команда \`/opencode fix\`](${commentUrl || `@${actor}`})`,
    "- **Реализация через `implement-spec`:** выполнена агентом OpenCode по команде в issue.",
    `- **Команда:** \`/opencode fix\` от @${actor} (${commandLine})`,
    `- **Запуск агента:** ${runUrl()}`,
    "",
    `Closes #${issueNumber}`,
    "",
    "## Evidence",
    "",
    "- **Before:** поведение до правки описано в исходном issue.",
    `- **After:** ${truncate(summary.split("\n")[0] || "изменения внесены агентом", 300)}`,
    "- **Red-green (если меняется правило бронирования):** если правка затрагивает правила бронирования, профильный red-green тест должен быть в diff или в комментариях к PR.",
    "- **Браузерный артефакт:** `browser-e2e-<head-sha>` — ссылка появится в артефактах CI.",
    "",
    "## Проверки",
    "",
    "- [ ] `mise run check` — полный набор в CI на этом PR",
    "- [ ] Авторевью OpenCode и замечания людей разобраны",
    "",
    "**Почему выбраны эти проверки:** агент не запускал shell-команды; полный набор проверок и Docker job выполняет CI, решение о дополнительных ручных проверках принимает ревьюер.",
    "",
    "## Merge Danger",
    "",
    "**Door:** two-way — изменения можно откатить обычным revert-коммитом.",
    "",
    "**Blast Radius:** Средний — определяется ревьюером по diff; агент менял только запрошенную область.",
    "",
    "## Откат",
    "",
    "Закрыть PR или откатить коммит revert-коммитом.",
    "",
    "## Чек-лист человека перед merge",
    "",
    "- [ ] Diff и результаты CI проверены",
    "- [ ] Head SHA PR совпадает с SHA в согласованных результатах проверки",
    "- [ ] Независимое ревью по `REVIEW.md` (если затронуты правила календаря/бронирования) разобрано",
    "- [ ] Решение о merge принято человеком",
    "",
    `<!-- opencode-agent-pr: issue-${issueNumber} -->`,
    "",
    `<sub>Репозиторий: ${repo} · OpenCode</sub>`,
  ].join("\n");
}

function prWorkspaceDir() {
  const dir = process.env.PR_WORKSPACE;
  if (!dir) {
    throw new Error(
      "Не задана переменная PR_WORKSPACE с каталогом checkout PR (ожидается отдельный подкаталог с доверенным checkout по умолчанию в корне).",
    );
  }
  return path.resolve(dir);
}

function verifyWorkspaceHead(workDir, expectedSha) {
  const actual = runGit(["rev-parse", "HEAD"], { cwd: workDir }).stdout.trim();
  if (expectedSha && actual !== expectedSha) {
    throw new Error(
      `Checkout в ${workDir} указывает на ${actual}, а ожидался head SHA PR ${expectedSha}.`,
    );
  }
  return actual;
}

function checkoutIssueBranch({ branch, authEnv, workDir }) {
  const status = runGit(["status", "--porcelain"], { cwd: workDir }).stdout.trim();
  if (status) {
    throw new Error("Рабочий каталог не чист перед созданием ветки агента.");
  }
  const remote = runGit(["ls-remote", "--heads", "origin", `refs/heads/${branch}`], {
    cwd: workDir,
    env: authEnv,
    allowFailure: true,
  });
  if (remote.status === 0 && remote.stdout.trim()) {
    runGit(["fetch", "origin", `refs/heads/${branch}`], {
      cwd: workDir,
      env: authEnv,
    });
    runGit(["checkout", "-B", branch, "FETCH_HEAD"], { cwd: workDir });
  } else {
    runGit(["checkout", "-B", branch], { cwd: workDir });
  }
}

async function main() {
  const repo = repository();
  const eventName = process.env.GITHUB_EVENT_NAME;
  const event = readGithubEvent();
  const comment = event.comment;
  if (!comment || !TRUSTED_ASSOCIATIONS.has(comment.author_association)) {
    console.log("Пропуск: комментарий не от доверенного автора.");
    return;
  }
  const command = parseAgentCommand(comment.body);
  if (!command) {
    console.log("Пропуск: команда /oc или /opencode не найдена.");
    return;
  }

  const isReview = eventName === "pull_request_review_comment";
  const isPr = isReview || Boolean(event.issue?.pull_request);
  const issueNumber = Number(
    process.env.ISSUE_NUMBER || (isReview ? event.pull_request?.number : event.issue?.number),
  );
  const prNumber = isPr ? Number(process.env.PR_NUMBER || issueNumber) : null;
  const defaultBranch = process.env.DEFAULT_BRANCH || "main";
  const headSha = process.env.PR_HEAD_SHA || event.pull_request?.head?.sha || "";
  const headRef = process.env.PR_HEAD_REF || event.pull_request?.head?.ref || "";
  const fixRequest = parseFixRequest(command.task);
  const model = process.env.OPENCODE_MODEL || "opencode/deepseek-v4.1-flash-free";

  // Read the prompt from the trusted default-branch checkout before touching any PR/agent branch.
  const promptTemplate = readTextFile(
    fixRequest.fix ? "docs/agents/prompts/fix.md" : "docs/agents/prompts/answer.md",
  );

  try {
    if (!Number.isInteger(issueNumber) || issueNumber <= 0) {
      throw new Error("Не удалось определить номер issue или PR из события.");
    }
    const workspace = process.cwd();
    const prDir = isPr ? prWorkspaceDir() : null;
    const workDir = prDir ?? workspace;
    if (isPr) {
      verifyWorkspaceHead(prDir, headSha);
    }

    const issueOrPr = isPr
      ? ghJson(["api", `repos/${repo}/pulls/${prNumber}`])
      : ghJson(["api", `repos/${repo}/issues/${issueNumber}`]);
    if (!issueOrPr) {
      throw new Error(`Не удалось прочитать ${isPr ? `PR #${prNumber}` : `issue #${issueNumber}`}`);
    }
    const comments = ghPaginatedList(
      `repos/${repo}/issues/${issueNumber}/comments?per_page=100`,
    ).slice(-8);
    const files = isPr ? ghPaginatedList(`repos/${repo}/pulls/${prNumber}/files?per_page=100`) : [];
    const diff = isPr ? runGh(["pr", "diff", String(prNumber), "--repo", repo]).stdout || "" : "";

    const contextParts = [
      isPr ? prContext(issueOrPr, comments, files, diff) : issueContext(issueOrPr, comments),
    ];
    if (isReview) {
      contextParts.push(reviewCommentContext(comment));
    }
    const context = contextParts.join("\n");
    const request = fixRequest.instruction || "Внеси изменения по описанию задачи и комментария.";
    const prompt = [
      promptTemplate.trim(),
      "",
      "---",
      "",
      "# Запрос пользователя",
      "",
      truncate(request, 4000),
      "",
      `Исходный комментарий: ${truncate(comment.body, 4000)}`,
      "",
      "# Контекст",
      "",
      context,
      "",
    ].join("\n");

    const agentToken = process.env.AGENT_GITHUB_TOKEN;
    const authEnv = fixRequest.fix && agentToken ? gitAuthEnv(agentToken) : null;
    let branch = null;

    if (fixRequest.fix) {
      if (!agentToken) {
        throw new Error("Не задан секрет AGENT_GITHUB_TOKEN для push ветки и создания PR");
      }
      if (isPr) {
        if (!headSha || !headRef) {
          throw new Error("Не удалось определить head SHA или ветку PR");
        }
        if (headRef === defaultBranch) {
          throw new Error(`Правки в ветку по умолчанию ${defaultBranch} запрещены`);
        }
        branch = headRef;
      } else {
        branch = `agent/issue-${issueNumber}`;
        checkoutIssueBranch({ branch, authEnv, workDir: workspace });
      }
    }

    const run = await runOpencode({
      prompt,
      name: `comment-${issueNumber}-run-${process.env.GITHUB_RUN_ID || "local"}`,
      mode: fixRequest.fix ? "edit" : "read",
      workDir,
    });

    if (!fixRequest.fix) {
      const body = appendFooter(
        truncate(run.response, 60000, "\n\n… (ответ сокращён)"),
        footer(run.model),
      );
      const url = postResponse({
        repo,
        isReview,
        prNumber,
        issueNumber,
        rootCommentId: comment.in_reply_to_id ?? comment.id,
        body,
      });
      console.log(`Ответ OpenCode опубликован: ${url}`);
      return;
    }

    const fixResult = parseFixResult(run.response);
    const status = runGit(["status", "--porcelain"], { cwd: workDir }).stdout.trim();
    if (!status) {
      const body = appendFooter(
        [
          fixResult.summary,
          "",
          "Изменения в файлах не потребовались, коммит и PR не создавались.",
        ].join("\n"),
        footer(run.model),
      );
      const url = postResponse({
        repo,
        isReview,
        prNumber,
        issueNumber,
        rootCommentId: comment.in_reply_to_id ?? comment.id,
        body,
      });
      console.log(`Правки не требуются, комментарий опубликован: ${url}`);
      return;
    }

    let reference = issueNumber;
    if (isPr) {
      const linked = /(?:closes|fixes|resolves)\s+#(\d+)/i.exec(issueOrPr.body ?? "");
      reference = linked ? Number(linked[1]) : prNumber;
    }
    const subject = withIssueReference(
      fixResult.commitMessage || "fix: apply requested changes",
      reference,
    );
    runGit(["add", "-A"], { cwd: workDir });
    runGit(
      [
        "-c",
        "user.name=opencode-agent",
        "-c",
        "user.email=opencode-agent@users.noreply.github.com",
        "commit",
        "-m",
        subject,
      ],
      { cwd: workDir },
    );
    const commitSha = runGit(["rev-parse", "HEAD"], { cwd: workDir }).stdout.trim();
    runGit(["push", "origin", `HEAD:refs/heads/${branch}`], {
      cwd: workDir,
      env: authEnv,
    });

    let prLink = "";
    if (isPr) {
      prLink = `PR #${prNumber}: ${issueOrPr.html_url}`;
    } else {
      const existingPrs = ghJson([
        "pr",
        "list",
        "--repo",
        repo,
        "--head",
        branch,
        "--state",
        "open",
        "--json",
        "number,url",
      ]);
      if (Array.isArray(existingPrs) && existingPrs.length > 0) {
        prLink = `PR #${existingPrs[0].number}: ${existingPrs[0].url}`;
      } else {
        const created = ghApiJson(
          "POST",
          `repos/${repo}/pulls`,
          {
            title: subject,
            head: branch,
            base: defaultBranch,
            body: buildPrBody({
              issueNumber,
              summary: fixResult.summary,
              actor: comment.user?.login ?? "unknown",
              reviewComment: isReview ? comment : null,
              commentUrl: comment.html_url,
              repo,
            }),
          },
          { env: agentGhEnv(agentToken) },
        );
        prLink = `PR #${created.number}: ${created.html_url}`;
      }
    }

    const body = appendFooter(
      [
        fixResult.summary,
        "",
        `- **Ветка:** \`${branch}\``,
        `- **Коммит:** \`${commitSha}\` (${subject})`,
        `- **PR:** ${prLink}`,
      ].join("\n"),
      footer(run.model),
    );
    const url = postResponse({
      repo,
      isReview,
      prNumber,
      issueNumber,
      rootCommentId: comment.in_reply_to_id ?? comment.id,
      body,
    });
    console.log(`Правки отправлены: ${branch} @ ${commitSha}, ${prLink}, комментарий: ${url}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    try {
      const body = appendFooter(
        [
          "Команда OpenCode не выполнена.",
          "",
          `- **Причина:** ${truncate(message, 500, "…")}`,
        ].join("\n"),
        footer(model),
      );
      postResponse({
        repo,
        isReview,
        prNumber,
        issueNumber,
        rootCommentId: comment.in_reply_to_id ?? comment.id,
        body,
      });
    } catch (commentError) {
      console.warn(
        "Не удалось сообщить об ошибке комментарием:",
        commentError instanceof Error ? commentError.message : String(commentError),
      );
    }
    throw error;
  }
}

await main();
