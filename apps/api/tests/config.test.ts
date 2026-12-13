import { afterEach, describe, expect, it, vi } from "vitest";
import { loadConfig } from "../src/config.js";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("loadConfig", () => {
  it("берёт порт из PORT", () => {
    vi.stubEnv("PORT", "8080");

    expect(loadConfig().port).toBe(8080);
  });

  it("слушает 3000, если PORT не задан", () => {
    vi.stubEnv("PORT", undefined);

    expect(loadConfig().port).toBe(3000);
  });

  it("игнорирует пустой или некорректный PORT", () => {
    vi.stubEnv("PORT", "  ");
    expect(loadConfig().port).toBe(3000);

    vi.stubEnv("PORT", "not-a-port");
    expect(loadConfig().port).toBe(3000);
  });
});
