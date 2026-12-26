import express, { type Express } from "express";
import type { Database } from "./db/database.ts";
import { errorHandler, notFoundHandler } from "./errors.ts";
import { healthRoutes } from "./health/routes.ts";

export function createApp(db: Database): Express {
  const app = express();
  app.disable("x-powered-by");

  app.use(healthRoutes(db));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
