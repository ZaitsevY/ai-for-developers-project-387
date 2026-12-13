import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";

const temporaryDirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

async function makeDir(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "booking-seed-test-"));
  temporaryDirs.push(dir);
  return dir;
}

const validConfig = (dir: string) => ({
  dataDir: path.join(dir, "data"),
  seedFile: path.resolve(import.meta.dirname, "../seed/db.seed.json"),
  webDistDir: path.join(dir, "missing-web"),
});

describe("хранилище", () => {
  it("падает с понятной ошибкой на битом db.json", async () => {
    const dir = await makeDir();
    const config = validConfig(dir);
    const { mkdir } = await import("node:fs/promises");
    await mkdir(config.dataDir, { recursive: true });
    await writeFile(path.join(config.dataDir, "db.json"), "{ это не json", "utf8");

    await expect(buildApp({ config, logger: false })).rejects.toThrow(/файл данных/i);
  });

  it("падает с понятной ошибкой на seed, не соответствующем схеме", async () => {
    const dir = await makeDir();
    const seedFile = path.join(dir, "bad-seed.json");
    await writeFile(
      seedFile,
      JSON.stringify({ owner: null, meetingTypes: [], bookings: [] }),
      "utf8",
    );

    await expect(
      buildApp({
        config: { ...validConfig(dir), seedFile },
        logger: false,
      }),
    ).rejects.toThrow(/seed-файл/i);
  });
});
