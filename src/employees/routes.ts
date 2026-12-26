import { and, eq, isNull } from "drizzle-orm";
import { Router } from "express";
import { hashPassword, passwordProblem } from "../auth/password.ts";
import { requireAdmin } from "../auth/require-admin.ts";
import { unauthenticated } from "../auth/require-session.ts";
import { deleteEmployeeSessions } from "../auth/sessions.ts";
import type { Database } from "../db/database.ts";
import { employees } from "../db/schema.ts";
import { ApiError } from "../errors.ts";
import { jsonBody, stringField, validationError } from "../request-body.ts";
import {
  normalizeUsername,
  toEmployeeResponse,
  usernameProblem,
} from "./employee.ts";

const roles = employees.role.enumValues;

/** Express does not infer the path parameters when `jsonBody` is in between. */
type Params = { id: string };

export function employeeRoutes(db: Database, now: () => Date): Router {
  const router = Router();

  // Every route in this router needs the admin role.
  router.use("/employees", requireAdmin);

  router.get("/employees", (_req, res) => {
    const all = db.select().from(employees).orderBy(employees.id).all();
    res.json({ employees: all.map(toEmployeeResponse) });
  });

  router.post("/employees", jsonBody, async (req, res) => {
    const username = stringField(req.body, "username");
    const password = stringField(req.body, "password");
    const roleName = stringField(req.body, "role");
    const role = roles.find((role) => role === roleName);
    checkField("username", usernameProblem(username));
    checkField("password", passwordProblem(password));
    if (!role) {
      throw validationError(`role must be one of: ${roles.join(", ")}`);
    }

    const passwordHash = await hashPassword(password);
    const employee = db.transaction((tx) => {
      checkAdminStillActive(tx, res.locals.employee.id);

      const [added] = tx
        .insert(employees)
        .values({
          username: normalizeUsername(username),
          passwordHash,
          role,
          createdAt: now(),
        })
        .onConflictDoNothing({ target: employees.username })
        .returning()
        .all();
      return added;
    });
    if (!employee) {
      throw new ApiError(409, "USERNAME_TAKEN", "Username is already taken");
    }
    res.status(201).json({ employee: toEmployeeResponse(employee) });
  });

  router.post("/employees/:id/deactivate", (req, res) => {
    const id = employeeId(req.params.id);
    if (id === res.locals.employee.id) {
      throw new ApiError(
        409,
        "CANNOT_DEACTIVATE_SELF",
        "Admins cannot deactivate themselves",
      );
    }
    if (!deactivateEmployee(db, id, now())) throw employeeNotFound();
    res.status(204).end();
  });

  router.put<Params>("/employees/:id/password", jsonBody, async (req, res) => {
    const id = employeeId(req.params.id);
    if (id === res.locals.employee.id) {
      throw new ApiError(
        409,
        "CANNOT_RESET_OWN_PASSWORD",
        "Admins cannot reset their own password, only change it",
      );
    }
    const password = stringField(req.body, "password");
    checkField("password", passwordProblem(password));

    const passwordHash = await hashPassword(password);
    db.transaction((tx) => {
      checkAdminStillActive(tx, res.locals.employee.id);
      // Also works for a deactivated employee, who stays deactivated.
      const { changes } = tx
        .update(employees)
        .set({ passwordHash })
        .where(eq(employees.id, id))
        .run();
      if (changes === 0) throw employeeNotFound();
      deleteEmployeeSessions(tx, id);
    });
    res.status(204).end();
  });

  return router;
}

/**
 * Deactivates the employee and ends all their sessions. A repeated call keeps
 * the original deactivation time. Returns false if there is no such employee.
 */
function deactivateEmployee(db: Database, id: number, now: Date): boolean {
  return db.transaction((tx) => {
    const employee = tx
      .select()
      .from(employees)
      .where(eq(employees.id, id))
      .get();
    if (!employee) return false;

    if (!employee.deactivatedAt) {
      tx.update(employees)
        .set({ deactivatedAt: now })
        .where(eq(employees.id, id))
        .run();
    }
    deleteEmployeeSessions(tx, id);
    return true;
  });
}

/** The admin can be deactivated while a password is being hashed. */
function checkAdminStillActive(
  db: Pick<Database, "select">,
  adminId: number,
): void {
  const activeAdmin = db
    .select()
    .from(employees)
    .where(and(eq(employees.id, adminId), isNull(employees.deactivatedAt)))
    .get();
  if (!activeAdmin) throw unauthenticated();
}

/** Reads an id from the path. No employee can have an id in another form. */
function employeeId(param: string): number {
  if (!/^[1-9][0-9]*$/.test(param)) throw employeeNotFound();
  return Number(param);
}

function employeeNotFound(): ApiError {
  return new ApiError(404, "NOT_FOUND", "Employee not found");
}

function checkField(name: string, problem: string | undefined): void {
  if (problem) throw validationError(`${name} ${problem}`);
}
