import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { employees, sessions } from "../db/schema.ts";
import type { Employee } from "../employees/employee.ts";

/** Seven days in milliseconds. Use does not extend a session. */
export const sessionLifetime = 7 * 24 * 60 * 60 * 1000;

/**
 * Creates a session and returns its token. Returns undefined if the employee
 * was deactivated or got another password after `verified` was read.
 */
export function createSession(
  db: Database,
  verified: Employee,
  now: Date,
): string | undefined {
  return db.transaction((tx) => {
    const employee = tx
      .select()
      .from(employees)
      .where(eq(employees.id, verified.id))
      .get();
    if (
      !employee ||
      employee.deactivatedAt ||
      employee.passwordHash !== verified.passwordHash
    ) {
      return undefined;
    }

    const token = randomBytes(32).toString("base64url");
    tx.insert(sessions)
      .values({
        tokenHash: hashToken(token),
        employeeId: employee.id,
        expiresAt: new Date(now.getTime() + sessionLifetime),
      })
      .run();
    return token;
  });
}

export function findSessionEmployee(
  db: Database,
  token: string,
  now: Date,
): Employee | undefined {
  return db
    .select({ employee: employees })
    .from(sessions)
    .innerJoin(employees, eq(sessions.employeeId, employees.id))
    .where(
      and(
        eq(sessions.tokenHash, hashToken(token)),
        gt(sessions.expiresAt, now),
      ),
    )
    .get()?.employee;
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
