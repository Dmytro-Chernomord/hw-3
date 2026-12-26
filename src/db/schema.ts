import { sql } from "drizzle-orm";
import { check, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

// After a change, run `npm run db:generate`.

export const employees = sqliteTable(
  "employees",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    /** Always lowercase, so that the unique constraint ignores letter case. */
    username: text().notNull().unique(),
    passwordHash: text("password_hash").notNull(),
    role: text({ enum: ["admin", "storekeeper"] }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    /** Empty while the employee is active. */
    deactivatedAt: integer("deactivated_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    check("employees_role", sql`${table.role} IN ('admin', 'storekeeper')`),
  ],
);

export const sessions = sqliteTable("sessions", {
  /** SHA-256 of the token. The token itself is only in the employee's cookie. */
  tokenHash: text("token_hash").primaryKey(),
  employeeId: integer("employee_id")
    .notNull()
    .references(() => employees.id),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
});

export const products = sqliteTable(
  "products",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    /** Always uppercase, so that the unique constraint ignores letter case. */
    sku: text().notNull().unique(),
    name: text().notNull(),
    unit: text({ enum: ["pcs", "kg", "l", "m"] }).notNull(),
    /** In thousandths of the unit. Empty if the product has no minimum stock. */
    minimumStock: integer("minimum_stock"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    check("products_unit", sql`${table.unit} IN ('pcs', 'kg', 'l', 'm')`),
  ],
);
