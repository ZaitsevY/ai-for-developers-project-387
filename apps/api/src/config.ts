import path from "node:path";
import { fileURLToPath } from "node:url";

const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const packageRoot = path.resolve(moduleDir, "..");

export interface AppConfig {
  host: string;
  port: number;
  dataDir: string;
  seedFile: string;
  webDistDir: string;
  timeZone: string;
  windowDays: number;
  logLevel: string;
}

function resolvePath(value: string | undefined, fallback: string): string {
  return path.resolve(value && value.trim() ? value : fallback);
}

function resolvePort(value: string | undefined, fallback: number): number {
  const parsed = Number(value?.trim());
  return Number.isInteger(parsed) && parsed > 0 && parsed <= 65_535 ? parsed : fallback;
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    host: overrides.host ?? process.env.HOST ?? "127.0.0.1",
    port: overrides.port ?? resolvePort(process.env.PORT, 3000),
    dataDir: overrides.dataDir ?? resolvePath(process.env.DATA_DIR, path.join(packageRoot, "data")),
    seedFile:
      overrides.seedFile ??
      resolvePath(process.env.SEED_FILE, path.join(packageRoot, "seed", "db.seed.json")),
    webDistDir:
      overrides.webDistDir ??
      resolvePath(process.env.WEB_DIST_DIR, path.join(packageRoot, "..", "web", "dist")),
    timeZone: overrides.timeZone ?? "Europe/Moscow",
    windowDays: overrides.windowDays ?? 14,
    logLevel: overrides.logLevel ?? process.env.LOG_LEVEL ?? "info",
  };
}
