import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";

const dir = ".github/workflows";
const files = readdirSync(dir)
  .filter((name) => name.endsWith(".yml") || name.endsWith(".yaml"))
  .map((name) => `${dir}/${name}`);

if (files.length === 0) {
  console.log("lint-workflows: workflows not found");
  process.exit(0);
}

// jactionlint does not accept a directory on Windows, so pass explicit files.
const result = spawnSync("jactionlint", files, { stdio: "inherit" });

if (result.error) {
  console.error("Не удалось запустить jactionlint:", result.error.message);
  process.exit(1);
}

process.exit(result.status ?? 1);
