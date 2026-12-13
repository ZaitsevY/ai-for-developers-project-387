import { existsSync } from "node:fs";
import path from "node:path";
import fastifyStatic from "@fastify/static";
import Fastify, { type FastifyInstance, type FastifyServerOptions } from "fastify";
import { ZodError } from "zod";
import { loadConfig, type AppConfig } from "./config.js";
import { Database } from "./db/database.js";
import { ApiProblem } from "./domain/errors.js";
import { registerRoutes } from "./routes.js";
import { BookingService } from "./services/booking-service.js";

export interface BuildAppOptions {
  config?: Partial<AppConfig>;
  logger?: FastifyServerOptions["logger"];
}

export interface BuiltApp {
  app: FastifyInstance;
  config: AppConfig;
  db: Database;
  service: BookingService;
}

function defaultLogger(config: AppConfig): FastifyServerOptions["logger"] {
  if (process.env.NODE_ENV === "production") {
    return { level: config.logLevel };
  }

  return {
    level: config.logLevel,
    transport: {
      target: "pino-pretty",
      options: {
        translateTime: "HH:MM:ss",
        ignore: "pid,hostname",
      },
    },
  };
}

function errorStatusCode(error: unknown): number | undefined {
  if (typeof error === "object" && error !== null && "statusCode" in error) {
    const value = (error as { statusCode?: unknown }).statusCode;
    return typeof value === "number" ? value : undefined;
  }
  return undefined;
}

function validationDetail(error: ZodError): string {
  return error.issues
    .map((issue) => {
      const path = issue.path.join(".");
      return path ? `${path}: ${issue.message}` : issue.message;
    })
    .join("; ");
}

export async function buildApp(options: BuildAppOptions = {}): Promise<BuiltApp> {
  const config = loadConfig(options.config);
  const app = Fastify({
    logger: options.logger ?? defaultLogger(config),
    bodyLimit: 1_000_000,
  });

  const db = await Database.open(config.dataDir, config.seedFile);
  const service = new BookingService(db, {
    timeZone: config.timeZone,
    windowDays: config.windowDays,
  });

  registerRoutes(app, service);

  const indexFile = path.join(config.webDistDir, "index.html");
  const hasWebBuild = existsSync(indexFile);

  if (hasWebBuild) {
    await app.register(fastifyStatic, {
      root: config.webDistDir,
      wildcard: false,
      index: ["index.html"],
    });
  }

  app.setNotFoundHandler((request, reply) => {
    const isApiRequest = request.url.startsWith("/api/");
    const acceptsHtml = (request.headers.accept ?? "").includes("text/html");

    if (!isApiRequest && request.method === "GET" && acceptsHtml && hasWebBuild) {
      return reply.type("text/html").sendFile("index.html");
    }

    const problem = ApiProblem.routeNotFound();
    return reply
      .status(problem.status)
      .type("application/problem+json")
      .send(problem.toProblemDetails());
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ApiProblem) {
      return reply
        .status(error.status)
        .type("application/problem+json")
        .send(error.toProblemDetails());
    }

    if (error instanceof ZodError) {
      const problem = ApiProblem.validation(validationDetail(error));
      return reply
        .status(problem.status)
        .type("application/problem+json")
        .send(problem.toProblemDetails());
    }

    const statusCode = errorStatusCode(error) ?? 500;
    if (statusCode >= 400 && statusCode < 500) {
      const problem = ApiProblem.validation("Некорректный запрос");
      return reply
        .status(statusCode)
        .type("application/problem+json")
        .send({ ...problem.toProblemDetails(), status: statusCode });
    }

    request.log.error({ err: error }, "Необработанная ошибка");
    const problem = ApiProblem.internal();
    return reply
      .status(problem.status)
      .type("application/problem+json")
      .send(problem.toProblemDetails());
  });

  return { app, config, db, service };
}
