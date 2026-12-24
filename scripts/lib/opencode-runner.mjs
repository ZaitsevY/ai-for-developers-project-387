import { closeSync, openSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import {
  ensureDir,
  extractOpencodeResponse,
  parseOpencodeEvents,
  readTextFile,
  reportDir,
  writeTextFile,
} from "./agent-common.mjs";

export const DEFAULT_OPENCODE_MODEL = "opencode/deepseek-v4.1-flash-free";

const READ_ONLY_PERMISSIONS = {
  "*": "deny",
  external_directory: "deny",
  read: "allow",
  glob: "allow",
  grep: "allow",
  list: "allow",
};

const EDIT_PERMISSIONS = {
  ...READ_ONLY_PERMISSIONS,
  edit: "allow",
};

const SENSITIVE_ENV_KEYS = [
  "AGENT_GITHUB_TOKEN",
  "GH_TOKEN",
  "GITHUB_TOKEN",
  "RELEASE_PLEASE_TOKEN",
  "RENDER_API_KEY",
  "HEXLET_ID",
  "GITHUB_EVENT_PATH",
];

function slugify(value) {
  return (
    String(value)
      .replace(/[^a-zA-Z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "opencode"
  );
}

function summarizeErrors(eventsFile) {
  try {
    const events = parseOpencodeEvents(readTextFile(eventsFile));
    return events
      .filter((event) => event.type === "error")
      .map((event) => {
        const error = event.error ?? event.properties?.error ?? event;
        if (typeof error === "string") {
          return error;
        }
        if (error && typeof error === "object") {
          return error.data?.message ?? error.message ?? error.name ?? JSON.stringify(error);
        }
        return String(error);
      })
      .join("; ");
  } catch {
    return "";
  }
}

function buildChildEnv(mode) {
  const env = { ...process.env };
  for (const key of SENSITIVE_ENV_KEYS) {
    delete env[key];
  }
  env.OPENCODE_DISABLE_PROJECT_CONFIG = "true";
  env.OPENCODE_DISABLE_AUTOUPDATE = "true";
  env.OPENCODE_CONFIG_CONTENT = JSON.stringify({
    $schema: "https://opencode.ai/config.json",
    share: "disabled",
    permission: mode === "edit" ? EDIT_PERMISSIONS : READ_ONLY_PERMISSIONS,
  });
  return env;
}

export function runOpencode({
  prompt,
  name,
  mode = "read",
  workDir = process.cwd(),
  timeoutMs = 20 * 60 * 1000,
}) {
  if (!process.env.OPENCODE_API_KEY) {
    throw new Error("Не задан секрет OPENCODE_API_KEY: вызов модели невозможен");
  }
  if (typeof prompt !== "string" || prompt.trim().length === 0) {
    throw new Error("Пустой промпт для OpenCode");
  }

  const dir = ensureDir(reportDir());
  const slug = slugify(name);
  const promptFile = path.join(dir, `${slug}.prompt.md`);
  const eventsFile = path.join(dir, `${slug}.events.jsonl`);
  const responseFile = path.join(dir, `${slug}.response.txt`);
  writeTextFile(promptFile, prompt);

  const model = process.env.OPENCODE_MODEL || DEFAULT_OPENCODE_MODEL;
  const binary = process.env.OPENCODE_BIN || "opencode";
  // Allow a local JS fixture via OPENCODE_BIN without relaxing production execution.
  const nodeScript = /\.(?:mjs|cjs|js)$/i.test(binary);
  const command = nodeScript ? process.execPath : binary;
  const args = [
    ...(nodeScript ? [binary] : []),
    "run",
    "--auto",
    "--model",
    model,
    "--format",
    "json",
    "--agent",
    "build",
  ];

  const eventsFd = openSync(eventsFile, "w");
  let result;
  try {
    result = spawnSync(command, args, {
      cwd: workDir,
      input: prompt,
      stdio: ["pipe", eventsFd, "inherit"],
      env: buildChildEnv(mode),
      timeout: timeoutMs,
      killSignal: "SIGTERM",
    });
  } finally {
    closeSync(eventsFd);
  }

  if (result.error) {
    throw new Error(
      `Не удалось запустить ${binary}: ${result.error.message}; события: ${eventsFile}`,
    );
  }
  if (result.status !== 0) {
    const details = summarizeErrors(eventsFile);
    throw new Error(
      `OpenCode завершился с кодом ${result.status ?? "unknown"}${result.signal ? ` (сигнал ${result.signal})` : ""}${details ? `: ${details}` : ""}; события сохранены в ${eventsFile}`,
    );
  }

  const eventsText = readTextFile(eventsFile);
  const response = extractOpencodeResponse(eventsText);
  writeTextFile(responseFile, `${response}\n`);
  console.log(response);
  return { response, promptFile, eventsFile, responseFile, model };
}
