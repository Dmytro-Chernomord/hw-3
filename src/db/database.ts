import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import * as schema from "./schema.ts";

const migrationsFolder = join(import.meta.dirname, "../../drizzle");

export type Database = ReturnType<typeof openDatabase>;

/** Opens the database file, creating it if needed, and applies pending migrations. */
export function openDatabase(path: string) {
  mkdirSync(dirname(path), { recursive: true });
  const db = drizzle(path, { schema });
  migrate(db, { migrationsFolder });
  return db;
}
