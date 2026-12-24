import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const AGENT_COMMAND_PATTERN = /(^|\s)\/(oc|opencode)(?=\s|$)/i;

export function parseAgentCommand(body) {
  if (typeof body !== "string") {
    return null;
  }
  const match = body.match(AGENT_COMMAND_PATTERN);
  if (!match) {
    return null;
  }
  const task = `${body.slice(0, match.index)} ${body.slice(match.index + match[0].length)}`
    .replace(/\s+/g, " ")
    .trim();
  return { command: match[2].toLowerCase(), task };
}

export function parseFixRequest(task) {
  const match = /^fix(?:\s+|$)/i.exec(task);
  if (!match) {
    return { fix: false, instruction: task.trim() };
  }
  const instruction = task.slice(match[0].length).trim();
  return { fix: true, instruction };
}

export function extractJsonObject(text) {
  if (typeof text !== "string") {
    throw new TypeError("Ожидалась строка с JSON");
  }
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const source = fenced ? fenced[1] : text;
  const start = source.indexOf("{");
  const end = source.lastIndexOf("}");
  if (start === -1 || end === -1 || end < start) {
    throw new Error("В ответе агента не найден JSON-объект");
  }
  const candidate = source.slice(start, end + 1);
  const parsed = JSON.parse(candidate);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Ответ агента должен быть JSON-объектом");
  }
  return parsed;
}

export function parseOpencodeEvents(eventsText) {
  const events = [];
  for (const line of eventsText.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("{")) {
      continue;
    }
    try {
      events.push(JSON.parse(trimmed));
    } catch {
      // OpenCode may print non-event diagnostic lines to stdout; ignore them.
    }
  }
  return events;
}

export function extractOpencodeResponse(eventsText) {
  const events = parseOpencodeEvents(eventsText);
  const errors = events
    .filter((event) => event.type === "error")
    .map((event) => {
      const error = event.error ?? event.properties?.error ?? event;
      if (typeof error === "string") {
        return error;
      }
      if (error && typeof error === "object") {
        const message = error.data?.message ?? error.message ?? error.name;
        return typeof message === "string" ? message : JSON.stringify(error);
      }
      return String(error);
    });
  if (errors.length > 0) {
    throw new Error(`OpenCode завершился с ошибкой: ${errors.join("; ")}`);
  }

  const texts = events
    .filter(
      (event) =>
        event.type === "text" &&
        typeof event.part?.text === "string" &&
        event.part.text.trim().length > 0,
    )
    .map((event) => event.part.text.trim());
  if (texts.length === 0) {
    throw new Error("OpenCode не вернул текстовый ответ");
  }
  return texts.at(-1);
}

export function parseUnifiedDiff(diff) {
  const linesByFile = new Map();
  let currentPath = null;
  let oldLeft = 0;
  let newLeft = 0;
  let newLine = 0;

  const addLine = (lineNumber) => {
    if (currentPath) {
      linesByFile.get(currentPath).add(lineNumber);
    }
  };

  for (const line of String(diff).split(/\r?\n/)) {
    const hunk = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (hunk) {
      oldLeft = hunk[2] === undefined ? 1 : Number(hunk[2]);
      newLeft = hunk[4] === undefined ? 1 : Number(hunk[4]);
      newLine = Number(hunk[3]);
      continue;
    }

    if (oldLeft > 0 || newLeft > 0) {
      if (line.startsWith("+")) {
        addLine(newLine);
        newLine += 1;
        newLeft -= 1;
      } else if (line.startsWith("-")) {
        oldLeft -= 1;
      } else if (line.startsWith(" ")) {
        if (newLeft > 0) {
          addLine(newLine);
        }
        newLine += 1;
        oldLeft -= 1;
        newLeft -= 1;
      } else if (line.startsWith("\\")) {
        // "\ No newline at end of file" does not consume hunk lines.
      } else {
        // Unexpected line ends the hunk to avoid swallowing subsequent headers.
        oldLeft = 0;
        newLeft = 0;
      }
      continue;
    }

    if (line.startsWith("diff --git ")) {
      currentPath = null;
    } else if (line.startsWith("+++ ")) {
      const target = line.slice(4).trim();
      if (target === "/dev/null") {
        currentPath = null;
      } else {
        currentPath = target.replace(/^b\//, "");
        if (!linesByFile.has(currentPath)) {
          linesByFile.set(currentPath, new Set());
        }
      }
    }
  }

  return linesByFile;
}

export function runGh(args, { env = {}, input, allowFailure = false } = {}) {
  const binary = process.env.GH_BIN || "gh";
  // Allow a local JS fixture via GH_BIN for dry-run checks without touching GitHub.
  const nodeScript = /\.(?:mjs|cjs|js)$/i.test(binary);
  const command = nodeScript ? process.execPath : binary;
  const commandArgs = nodeScript ? [binary, ...args] : args;
  const result = spawnSync(command, commandArgs, {
    encoding: "utf8",
    input,
    maxBuffer: 64 * 1024 * 1024,
    env: {
      ...process.env,
      GH_PROMPT_DISABLED: "1",
      ...env,
    },
  });
  if (result.error) {
    throw new Error(`Не удалось запустить gh: ${result.error.message}`);
  }
  if (result.status !== 0 && !allowFailure) {
    const stderr = (result.stderr || "").trim();
    const stdout = (result.stdout || "").trim();
    throw new Error(
      `gh ${args.join(" ")} завершился с кодом ${result.status}: ${stderr || stdout || "без вывода"}`,
    );
  }
  return result;
}

export function ghJson(args, options) {
  const result = runGh(args, options);
  const output = (result.stdout || "").trim();
  if (!output) {
    return null;
  }
  return JSON.parse(output);
}

export function ghPaginatedList(endpoint, options = {}) {
  const result = runGh(["api", "--paginate", "--slurp", endpoint], options);
  const output = (result.stdout || "").trim();
  if (!output) {
    return [];
  }
  const pages = JSON.parse(output);
  if (!Array.isArray(pages)) {
    return [];
  }
  return pages.flat();
}

export function ghApiJson(method, endpoint, payload, options = {}) {
  const result = runGh(["api", "--method", method, endpoint, "--input", "-"], {
    ...options,
    input: JSON.stringify(payload),
  });
  const output = (result.stdout || "").trim();
  if (!output) {
    return null;
  }
  return JSON.parse(output);
}

export function runGit(args, { env = {}, input, allowFailure = false, cwd } = {}) {
  const result = spawnSync("git", args, {
    encoding: "utf8",
    cwd,
    input,
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, ...env },
  });
  if (result.error) {
    throw new Error(`Не удалось запустить git: ${result.error.message}`);
  }
  if (result.status !== 0 && !allowFailure) {
    const stderr = (result.stderr || "").trim();
    const stdout = (result.stdout || "").trim();
    throw new Error(
      `git ${args.join(" ")} завершился с кодом ${result.status}: ${stderr || stdout || "без вывода"}`,
    );
  }
  return result;
}

function findMarkerComment(issueNumber, marker, options = {}) {
  const repo = repository();
  const comments = ghPaginatedList(
    `repos/${repo}/issues/${issueNumber}/comments?per_page=100`,
    options,
  );
  return (
    comments.find((comment) => typeof comment.body === "string" && comment.body.includes(marker)) ??
    null
  );
}

export function postIssueComment(issueNumber, body, options = {}) {
  const repo = repository();
  return ghApiJson("POST", `repos/${repo}/issues/${issueNumber}/comments`, { body }, options);
}

export function upsertIssueComment(issueNumber, marker, body, options = {}) {
  const repo = repository();
  const existing = findMarkerComment(issueNumber, marker, options);
  if (existing) {
    return ghApiJson("PATCH", `repos/${repo}/issues/comments/${existing.id}`, { body }, options);
  }
  return postIssueComment(issueNumber, body, options);
}

export function ensureLabel(name, { color, description }, options = {}) {
  const repo = repository();
  const labels = ghJson(
    ["label", "list", "--repo", repo, "--limit", "1000", "--json", "name"],
    options,
  );
  if (Array.isArray(labels) && labels.some((label) => label.name === name)) {
    return false;
  }
  runGh(
    ["label", "create", name, "--repo", repo, "--color", color, "--description", description],
    options,
  );
  return true;
}

export function writeGithubOutput(values) {
  const target = process.env.GITHUB_OUTPUT;
  if (!target) {
    return;
  }
  const lines = Object.entries(values).map(([key, value]) => `${key}=${String(value ?? "")}`);
  appendFileSync(target, `${lines.join("\n")}\n`);
}

export function appendStepSummary(markdown) {
  const target = process.env.GITHUB_STEP_SUMMARY;
  if (!target) {
    return;
  }
  appendFileSync(target, markdown.endsWith("\n") ? markdown : `${markdown}\n`);
}

export function ensureDir(dir) {
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function writeTextFile(file, content) {
  ensureDir(path.dirname(file));
  writeFileSync(file, content, "utf8");
}

export function readTextFile(file) {
  return readFileSync(file, "utf8");
}

export function readGithubEvent() {
  const eventPath = process.env.GITHUB_EVENT_PATH;
  if (!eventPath) {
    throw new Error("Не задана переменная GITHUB_EVENT_PATH");
  }
  return JSON.parse(readFileSync(eventPath, "utf8"));
}

export function repository() {
  const repo = process.env.GITHUB_REPOSITORY;
  if (!repo) {
    throw new Error("Не задана переменная GITHUB_REPOSITORY");
  }
  return repo;
}

export function runUrl() {
  const server = process.env.GITHUB_SERVER_URL || "https://github.com";
  return `${server}/${repository()}/actions/runs/${process.env.GITHUB_RUN_ID || "0"}`;
}

export function reportDir() {
  return process.env.AGENT_REPORT_DIR || path.join(process.env.RUNNER_TEMP || "", "agent-reports");
}

export function truncate(text, maxLength, suffix = "\n\n… (ответ сокращён)") {
  const raw = String(text ?? "");
  if (raw.length <= maxLength) {
    return raw;
  }
  return raw.slice(0, Math.max(0, maxLength - suffix.length)) + suffix;
}

export function positiveInteger(value, fallback, name) {
  const raw = value ?? fallback;
  if (!/^[1-9][0-9]*$/.test(String(raw))) {
    throw new Error(`${name} должен быть целым положительным числом, получено: ${raw}`);
  }
  return Number(raw);
}

export function appendFooter(body, footer) {
  return `${body.trim()}${footer ? `\n\n${footer}` : ""}`;
}
