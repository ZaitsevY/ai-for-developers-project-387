import {
  appendStepSummary,
  ghJson,
  ghPaginatedList,
  parseAgentCommand,
  parseFixRequest,
  positiveInteger,
  postIssueComment,
  readGithubEvent,
  repository,
  runUrl,
  writeGithubOutput,
  upsertIssueComment,
} from "../lib/agent-common.mjs";

const TRUSTED_ASSOCIATIONS = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);
const FORK_MARKER = "<!-- opencode-fork-guard -->";

function output(values) {
  writeGithubOutput({
    allowed: "false",
    is_pr: "false",
    issue_number: "",
    pr_number: "",
    head_sha: "",
    head_ref: "",
    checkout_ref: "",
    default_branch: "main",
    mode: "answer",
    ...values,
  });
}

function annotateError(title, message) {
  const singleLine = String(message).replace(/\s+/g, " ").trim();
  console.log(`::error title=${title}::${singleLine}`);
}

function postNotice(issueNumber, body) {
  try {
    postIssueComment(issueNumber, body);
  } catch (error) {
    console.warn(
      "Не удалось опубликовать комментарий с объяснением:",
      error instanceof Error ? error.message : String(error),
    );
  }
}

function countTrustedCommands(endpoint) {
  const comments = ghPaginatedList(endpoint);
  return comments.filter(
    (comment) =>
      TRUSTED_ASSOCIATIONS.has(comment.author_association) &&
      parseAgentCommand(comment.body) !== null,
  ).length;
}

function fail({ title, message, issueNumber, comment }) {
  annotateError(title, message);
  appendStepSummary([`### ${title}`, "", message, ""].join("\n"));
  if (comment && issueNumber) {
    postNotice(issueNumber, comment);
  }
  output({ allowed: "false" });
  process.exitCode = 1;
}

function main() {
  const eventName = process.env.GITHUB_EVENT_NAME;
  const event = readGithubEvent();
  const repo = repository();
  const comment = event.comment;
  const association = comment?.author_association;

  if (!TRUSTED_ASSOCIATIONS.has(association)) {
    console.log(
      `Пропуск: автор комментария (${association ?? "неизвестно"}) не входит в доверенные роли.`,
    );
    output({});
    return;
  }

  const command = parseAgentCommand(comment?.body);
  if (!command) {
    console.log("Пропуск: в комментарии нет команды /oc или /opencode.");
    output({});
    return;
  }
  const fix = parseFixRequest(command.task).fix;

  let isPr;
  let issueNumber;
  let prNumber;
  if (eventName === "pull_request_review_comment") {
    isPr = true;
    issueNumber = event.pull_request.number;
    prNumber = event.pull_request.number;
  } else if (eventName === "issue_comment") {
    isPr = Boolean(event.issue.pull_request);
    issueNumber = event.issue.number;
    prNumber = isPr ? issueNumber : null;
  } else {
    throw new Error(`Неподдерживаемое событие: ${eventName}`);
  }

  output({
    allowed: "false",
    is_pr: String(isPr),
    issue_number: String(issueNumber),
    pr_number: prNumber ? String(prNumber) : "",
    mode: fix ? "fix" : "answer",
  });

  let headSha = "";
  let headRef = "";
  let defaultBranch = "main";

  if (isPr) {
    const pr = ghJson(["api", `repos/${repo}/pulls/${prNumber}`]);
    if (!pr) {
      throw new Error(`Не удалось получить PR #${prNumber}`);
    }
    headSha = pr.head?.sha ?? "";
    headRef = pr.head?.ref ?? "";
    defaultBranch = pr.base?.repo?.default_branch || defaultBranch;

    if (pr.state !== "open") {
      console.log(`Пропуск: PR #${prNumber} находится в состоянии ${pr.state}.`);
      output({
        is_pr: "true",
        issue_number: String(issueNumber),
        pr_number: String(prNumber),
        head_sha: headSha,
        head_ref: headRef,
        default_branch: defaultBranch,
        mode: fix ? "fix" : "answer",
      });
      return;
    }

    if (
      pr.head?.repo?.full_name !== repo ||
      pr.base?.repo?.full_name !== repo ||
      !headSha ||
      !headRef
    ) {
      console.log(
        `Пропуск: PR #${prNumber} пришёл из fork или без head-ветки; код форка не загружается.`,
      );
      upsertIssueComment(
        prNumber,
        FORK_MARKER,
        [
          FORK_MARKER,
          "Автоматические команды OpenCode отключены для PR из fork-репозитория: workflow не загружает код форка с секретами репозитория.",
          "",
          "Запустите команду в issue или в PR из ветки этого репозитория.",
        ].join("\n"),
      );
      output({
        is_pr: "true",
        issue_number: String(issueNumber),
        pr_number: String(prNumber),
        head_sha: headSha,
        head_ref: headRef,
        default_branch: defaultBranch,
        mode: fix ? "fix" : "answer",
      });
      return;
    }

    if (headRef === defaultBranch) {
      fail({
        title: "Защита ветки OpenCode",
        message: `PR #${prNumber} указывает на ветку по умолчанию ${defaultBranch}; правки в неё запрещены.`,
        issueNumber,
      });
      return;
    }

    const maxRuns = positiveInteger(process.env.MAX_RUNS_PER_PR, "3", "OPENCODE_MAX_RUNS_PER_PR");
    const count =
      countTrustedCommands(`repos/${repo}/issues/${prNumber}/comments?per_page=100`) +
      countTrustedCommands(`repos/${repo}/pulls/${prNumber}/comments?per_page=100`);
    const logs = runUrl();
    console.log(`PR #${prNumber}, head SHA: ${headSha}`);
    console.log(`Использовано запусков на PR: ${count}, лимит: ${maxRuns}`);
    console.log(`Логи запуска: ${logs}`);
    if (count > maxRuns) {
      fail({
        title: "Лимит запусков OpenCode",
        message: `Лимит запусков OpenCode на PR #${prNumber} исчерпан (${count} > ${maxRuns}). Модель не вызывается. Head SHA: ${headSha}. Логи: ${logs}`,
        issueNumber,
        comment: [
          "### OpenCode: лимит запусков исчерпан",
          "",
          `**Причина:** на PR #${prNumber} найдено запускающих комментариев: ${count} при лимите ${maxRuns}. Вызов модели пропущен.`,
          "",
          `- **Head SHA:** \`${headSha}\``,
          `- **Логи запуска:** ${logs}`,
        ].join("\n"),
      });
      return;
    }
  } else {
    defaultBranch = event.repository?.default_branch || defaultBranch;
  }

  const tokenAvailable =
    process.env.HAS_AGENT_TOKEN === "true" || Boolean(process.env.AGENT_GITHUB_TOKEN);
  if (fix && !tokenAvailable) {
    const message = `Команда \`/opencode fix\` не выполнена: в настройках репозитория не задан секрет \`AGENT_GITHUB_TOKEN\`. Нужен fine-grained PAT с правами Contents (read/write), Pull requests (read/write) и Metadata (read): он используется для push ветки и создания PR, чтобы запускались CI и авторевью. Логи: ${runUrl()}`;
    fail({
      title: "Не настроен AGENT_GITHUB_TOKEN",
      message,
      issueNumber,
      comment: message,
    });
    return;
  }

  output({
    allowed: "true",
    is_pr: String(isPr),
    issue_number: String(issueNumber),
    pr_number: prNumber ? String(prNumber) : "",
    head_sha: headSha,
    head_ref: headRef,
    checkout_ref: isPr ? headSha : "",
    default_branch: defaultBranch,
    mode: fix ? "fix" : "answer",
  });
  console.log(
    `Команда /${command.command}${fix ? " fix" : ""} разрешена (${fix ? "правки кода" : "ответ без правок"}).`,
  );
}

try {
  main();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  annotateError("Ошибка preflight OpenCode", message);
  output({});
  process.exitCode = 1;
}
