import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import type { Booking, DatabaseShape } from "../src/domain/schemas.js";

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
    await mkdir(config.dataDir, { recursive: true });
    await writeFile(path.join(config.dataDir, "db.json"), "{ это не json", "utf8");

    await expect(buildApp({ config, logger: false })).rejects.toThrow(/файл данных/i);
  });

  it("открывает файл базы без поля topic и отдаёт старые записи с пустой темой", async () => {
    const dir = await makeDir();
    const config = validConfig(dir);
    const seed = JSON.parse(await readFile(config.seedFile, "utf8")) as DatabaseShape;
    const legacyBooking = {
      id: "bk-legacy",
      meetingTypeId: "mt-intro-30",
      meetingTypeTitle: "Знакомство",
      durationMinutes: 30,
      start: "2099-01-02T07:00:00.000Z",
      end: "2099-01-02T07:30:00.000Z",
      createdAt: "2099-01-01T07:00:00.000Z",
    };
    await mkdir(config.dataDir, { recursive: true });
    await writeFile(
      path.join(config.dataDir, "db.json"),
      JSON.stringify({ ...seed, bookings: [legacyBooking] }),
      "utf8",
    );

    const { app } = await buildApp({ config, logger: false });
    try {
      const byId = await app.inject({ method: "GET", url: "/api/bookings/bk-legacy" });
      expect(byId.statusCode).toBe(200);
      expect(byId.json<Booking>().topic).toBe("");

      const upcoming = await app.inject({
        method: "GET",
        url: "/api/owner/bookings/upcoming",
      });
      expect(upcoming.statusCode).toBe(200);
      expect(upcoming.json<Booking[]>()).toEqual([
        expect.objectContaining({ id: "bk-legacy", topic: "" }),
      ]);
    } finally {
      await app.close();
    }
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
