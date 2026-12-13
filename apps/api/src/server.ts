import { buildApp } from "./app.js";

async function main(): Promise<void> {
  const { app, config } = await buildApp();

  await app.listen({ host: config.host, port: config.port });

  const address = app.server.address();
  const port = address && typeof address === "object" ? address.port : config.port;
  const printableHost = config.host === "0.0.0.0" ? "127.0.0.1" : config.host;
  console.log(`[api] listening on http://${printableHost}:${port}`);

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    app.log.info({ signal }, "Останавливаем сервер");
    try {
      await app.close();
      process.exit(0);
    } catch (error) {
      app.log.error({ err: error }, "Ошибка при остановке сервера");
      process.exit(1);
    }
  };

  process.on("SIGINT", () => {
    void shutdown("SIGINT");
  });
  process.on("SIGTERM", () => {
    void shutdown("SIGTERM");
  });
}

main().catch((error: unknown) => {
  console.error("Не удалось запустить API:", error);
  process.exit(1);
});
