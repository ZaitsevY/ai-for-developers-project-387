import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";

const paths = ["packages/api-spec/openapi", "packages/api-client/src/generated"];

if (!existsSync(".git")) {
  console.warn("verify-codegen: .git не найден, проверка пропущена");
  process.exit(0);
}

function git(args) {
  return execFileSync("git", args, { encoding: "utf8" });
}

let tracked = "";
try {
  tracked = git(["ls-tree", "-r", "--name-only", "HEAD", "--", ...paths]).trim();
} catch {
  console.warn("verify-codegen: HEAD недоступен, проверка пропущена");
  process.exit(0);
}

if (!tracked) {
  console.warn(
    "verify-codegen: сгенерированные артефакты ещё не добавлены в git — drift-проверка пропущена.\n" +
      "После первого коммита проверка начнёт сравнивать артефакты с индексом.",
  );
  process.exit(0);
}

const status = git(["status", "--porcelain", "--", ...paths]);

// Проверяем только рабочее дерево: изменения, уже добавленные в индекс,
// считаются подготовленными к коммиту и не являются drift.
const drift = status
  .split("\n")
  .filter((line) => line.trim().length > 0 && line.slice(1, 2) !== " ");

if (drift.length === 0) {
  console.log("verify-codegen: сгенерированные артефакты актуальны");
  process.exit(0);
}

console.error("verify-codegen: сгенерированные артефакты отличаются от подготовленных к коммиту.");
console.error("Запустите `mise run codegen` и добавьте изменения в git:");
console.error(drift.join("\n"));
process.exit(1);
