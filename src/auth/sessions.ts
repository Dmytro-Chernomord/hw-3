import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull, lte, ne } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { employees, sessions } from "../db/schema.ts";
import type { Employee } from "../employees/employee.ts";

/** Seven days in milliseconds. Use does not extend a session. */
export const sessionLifetime = 7 * 24 * 60 * 60 * 1000;

/**
 * Creates a session and returns its token. Also deletes the session of
 * `replacedToken`, if any, and the expired sessions of all employees. Changes
 * nothing and returns undefined if the employee was deactivated or got another
 * password after `verified` was read.
 */
export function createSession(
  db: Database,
  verified: Employee,
  replacedToken: string | undefined,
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

    if (replacedToken) deleteSession(tx, replacedToken);
    tx.delete(sessions).where(lte(sessions.expiresAt, now)).run();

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

/** Accepts a transaction too. */
export function deleteSession(
  db: Pick<Database, "delete">,
  token: string,
): void {
  db.delete(sessions)
    .where(eq(sessions.tokenHash, hashToken(token)))
    .run();
}

/** Accepts a transaction too. */
export function deleteEmployeeSessions(
  db: Pick<Database, "delete">,
  employeeId: number,
): void {
  db.delete(sessions).where(eq(sessions.employeeId, employeeId)).run();
}

/**
 * Saves a new password hash and deletes all sessions of the employee except the
 * one of `keptToken`. Changes nothing and returns false if the employee was
 * deactivated or got another password after `verified` was read.
 */
export function replacePassword(
  db: Database,
  verified: Employee,
  passwordHash: string,
  keptToken: string,
): boolean {
  return db.transaction((tx) => {
    const { changes } = tx
      .update(employees)
      .set({ passwordHash })
      .where(
        and(
          eq(employees.id, verified.id),
          isNull(employees.deactivatedAt),
          eq(employees.passwordHash, verified.passwordHash),
        ),
      )
      .run();
    if (changes === 0) return false;

    tx.delete(sessions)
      .where(
        and(
          eq(sessions.employeeId, verified.id),
          ne(sessions.tokenHash, hashToken(keptToken)),
        ),
      )
      .run();
    return true;
  });
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
