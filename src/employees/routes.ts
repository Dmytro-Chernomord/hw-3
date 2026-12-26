import { Router } from "express";
import { hashPassword, passwordProblem } from "../auth/password.ts";
import { requireAdmin } from "../auth/require-admin.ts";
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

    const [employee] = db
      .insert(employees)
      .values({
        username: normalizeUsername(username),
        passwordHash: await hashPassword(password),
        role,
        createdAt: now(),
      })
      .onConflictDoNothing({ target: employees.username })
      .returning()
      .all();
    if (!employee) {
      throw new ApiError(409, "USERNAME_TAKEN", "Username is already taken");
    }
    res.status(201).json({ employee: toEmployeeResponse(employee) });
  });

  return router;
}

function checkField(name: string, problem: string | undefined): void {
  if (problem) throw validationError(`${name} ${problem}`);
}
