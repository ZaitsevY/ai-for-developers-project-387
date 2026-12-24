import { createHash } from "node:crypto";
import {
  appendFileSync,
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

// Pinned OpenCode CLI for deterministic GitHub Actions runs.
const OPENCODE_VERSION = "1.19.6";
const OPENCODE_INTEGRITY =
  "sha512-SUQS023u46+2+wMUej1Cm8VSFpHUd2c6cO4m2r7suRaCgrdIjR1iXr7ebl31xb/gHzaYS65xnj1fxRqHpzhU1A==";
const OPENCODE_TARBALL =
  "https://registry.npmjs.org/opencode-linux-x64/-/opencode-linux-x64-1.19.6.tgz";

if (process.platform !== "linux" || process.arch !== "x64") {
  throw new Error(
    `Установка OpenCode в workflow поддерживается только для linux-x64, получено ${process.platform}-${process.arch}`,
  );
}

const response = await fetch(OPENCODE_TARBALL);
if (!response.ok) {
  throw new Error(`Не удалось скачать OpenCode ${OPENCODE_VERSION}: HTTP ${response.status}`);
}

const tarball = Buffer.from(await response.arrayBuffer());
const actualIntegrity = `sha512-${createHash("sha512").update(tarball).digest("base64")}`;
if (actualIntegrity !== OPENCODE_INTEGRITY) {
  throw new Error(
    `Не совпала контрольная сумма OpenCode ${OPENCODE_VERSION}: ожидалось ${OPENCODE_INTEGRITY}, получено ${actualIntegrity}`,
  );
}

const tempDir = mkdtempSync(path.join(tmpdir(), "opencode-install-"));
try {
  const tarballPath = path.join(tempDir, "opencode.tgz");
  writeFileSync(tarballPath, tarball);
  const extract = spawnSync("tar", ["-xzf", tarballPath, "-C", tempDir, "package/bin/opencode"], {
    stdio: "inherit",
  });
  if (extract.error) {
    throw extract.error;
  }
  if (extract.status !== 0) {
    throw new Error(`tar завершился с кодом ${extract.status}`);
  }

  const installDir = path.join(homedir(), ".opencode", "bin");
  mkdirSync(installDir, { recursive: true });
  const destination = path.join(installDir, "opencode");
  copyFileSync(path.join(tempDir, "package", "bin", "opencode"), destination);
  chmodSync(destination, 0o755);

  if (process.env.GITHUB_PATH) {
    appendFileSync(process.env.GITHUB_PATH, `${installDir}\n`, "utf8");
  }

  const versionCheck = spawnSync(destination, ["--version"], { encoding: "utf8" });
  if (versionCheck.status !== 0) {
    throw new Error(
      `opencode --version завершился с кодом ${versionCheck.status}: ${versionCheck.stderr}`,
    );
  }
  console.log(`OpenCode ${OPENCODE_VERSION} установлен: ${versionCheck.stdout.trim()}`);
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
