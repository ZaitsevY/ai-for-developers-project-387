import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export async function openBuiltApp(name) {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), `call-booking-${name}-`));
  let app;

  async function cleanup() {
    if (app) {
      await app.close().catch(() => {});
    }
    await rm(dataDir, { recursive: true, force: true });
  }

  try {
    const appModule = await import(
      new URL(`../../apps/api/dist/app.js?${name}=${Date.now()}`, import.meta.url)
    );
    const built = await appModule.buildApp({
      logger: false,
      config: {
        host: "127.0.0.1",
        port: 0,
        dataDir,
        seedFile: path.join(projectRoot, "apps/api/seed/db.seed.json"),
        webDistDir: path.join(projectRoot, "apps/web/dist"),
        logLevel: "silent",
      },
    });
    app = built.app;
    await app.listen({ host: "127.0.0.1", port: 0 });

    const address = app.server.address();
    if (!address || typeof address !== "object") {
      throw new Error("Сервер не сообщил адрес");
    }

    let closed = false;
    return {
      app,
      baseUrl: `http://127.0.0.1:${address.port}`,
      async close() {
        if (closed) {
          return;
        }
        closed = true;
        await cleanup();
      },
    };
  } catch (error) {
    await cleanup();
    throw error;
  }
}
