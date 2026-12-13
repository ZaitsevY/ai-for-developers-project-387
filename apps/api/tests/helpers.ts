import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import type { AvailabilityDto } from "../src/services/booking-service.js";

export interface TestContext {
  app: FastifyInstance;
  dir: string;
  cleanup: () => Promise<void>;
}

export async function createTestApp(): Promise<TestContext> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "booking-api-test-"));
  const seedFile = path.resolve(import.meta.dirname, "../seed/db.seed.json");

  const { app } = await buildApp({
    config: {
      dataDir: path.join(dir, "data"),
      seedFile,
      webDistDir: path.join(dir, "missing-web"),
    },
    logger: false,
  });

  return {
    app,
    dir,
    cleanup: async () => {
      await app.close();
      await rm(dir, { recursive: true, force: true });
    },
  };
}

export async function getAvailability(
  app: FastifyInstance,
  meetingTypeId: string,
): Promise<AvailabilityDto> {
  const response = await app.inject({
    method: "GET",
    url: `/api/meeting-types/${meetingTypeId}/availability`,
  });

  if (response.statusCode !== 200) {
    throw new Error(`Availability failed: ${response.statusCode} ${response.body}`);
  }

  return response.json<AvailabilityDto>();
}
