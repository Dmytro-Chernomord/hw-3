import { sql } from "drizzle-orm";
import { Router } from "express";
import type { Database } from "../db/database.ts";

export function healthRoutes(db: Database): Router {
  const router = Router();

  router.get("/health", (_req, res) => {
    try {
      // Unlike SELECT 1, this reads the file, so it also detects a damaged database.
      db.get(sql`SELECT count(*) FROM sqlite_master`);
    } catch (error) {
      console.error("Health check failed:", error);
      res.status(503).json({ status: "error" });
      return;
    }
    res.json({ status: "ok" });
  });

  return router;
}
