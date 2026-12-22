import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";

const isCi = process.env.CI === "true" || process.env.CI === "1";

function run(command, args) {
  const result =
    process.platform === "win32"
      ? spawnSync([command, ...args].join(" "), {
          stdio: "inherit",
          shell: true,
        })
      : spawnSync(command, args, { stdio: "inherit" });

  if (result.error) {
    console.error(`Не удалось запустить ${command}:`, result.error.message);
    process.exit(1);
  }

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

const installArgs = ["install"];
if (isCi && existsSync("pnpm-lock.yaml")) {
  installArgs.push("--frozen-lockfile");
}

run("pnpm", installArgs);

const browserArgs = ["exec", "playwright", "install"];
if (process.platform === "linux" && !isCi) {
  browserArgs.push("--with-deps");
}
browserArgs.push("chromium");
run("pnpm", browserArgs);

// В CI хуки не нужны, а вне git-репозитория их некуда устанавливать.
if (!isCi && existsSync(".git")) {
  run("hk", ["install", "--mise"]);
}
