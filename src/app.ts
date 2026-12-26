import express, { type Express } from "express";
import { requireSession } from "./auth/require-session.ts";
import { authRoutes, loginRoutes } from "./auth/routes.ts";
import type { Database } from "./db/database.ts";
import { employeeRoutes } from "./employees/routes.ts";
import { errorHandler, notFoundHandler } from "./errors.ts";
import { healthRoutes } from "./health/routes.ts";
import { productRoutes } from "./products/routes.ts";

export type AppOptions = {
  /** Returns the current time. Tests replace it to check session expiry. */
  now?: () => Date;
  /** Whether browsers send the session cookie only over HTTPS. */
  secureCookie?: boolean;
};

export function createApp(
  db: Database,
  { now = () => new Date(), secureCookie = true }: AppOptions = {},
): Express {
  const app = express();
  app.disable("x-powered-by");

  app.use(healthRoutes(db));
  app.use(loginRoutes(db, { now, secureCookie }));

  // Every route below needs a session. Add new routes here.
  app.use(requireSession(db, now));
  app.use(authRoutes(db, { secureCookie }));
  app.use(employeeRoutes(db, now));
  app.use(productRoutes(db, now));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
