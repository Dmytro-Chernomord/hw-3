import { eq } from "drizzle-orm";
import { Router } from "express";
import type { Database } from "../db/database.ts";
import { employees } from "../db/schema.ts";
import {
  normalizeUsername,
  toEmployeeResponse,
  usernameProblem,
} from "../employees/employee.ts";
import { ApiError } from "../errors.ts";
import { jsonBody, stringField, validationError } from "../request-body.ts";
import { hashPassword, passwordProblem, verifyPassword } from "./password.ts";
import {
  clearSessionCookie,
  readSessionToken,
  setSessionCookie,
} from "./session-cookie.ts";
import { createSession, deleteSession, replacePassword } from "./sessions.ts";

type LoginOptions = { now: () => Date; secureCookie: boolean };

/** Login is separate from the other auth routes because it needs no session. */
export function loginRoutes(
  db: Database,
  { now, secureCookie }: LoginOptions,
): Router {
  const router = Router();

  router.post("/auth/login", jsonBody, async (req, res) => {
    const username = stringField(req.body, "username");
    const password = stringField(req.body, "password");

    const employee = usernameProblem(username)
      ? undefined
      : db
          .select()
          .from(employees)
          .where(eq(employees.username, normalizeUsername(username)))
          .get();
    // Runs for an unknown username too, so that the response time is the same.
    const matches = await verifyPassword(password, employee?.passwordHash);
    const token =
      employee && matches
        ? createSession(db, employee, readSessionToken(req), now())
        : undefined;
    if (!employee || !token) {
      throw new ApiError(
        401,
        "INVALID_CREDENTIALS",
        "Invalid username or password",
      );
    }

    setSessionCookie(res, token, secureCookie);
    res.json({ employee: toEmployeeResponse(employee) });
  });

  return router;
}

export function authRoutes(
  db: Database,
  { secureCookie }: { secureCookie: boolean },
): Router {
  const router = Router();

  router.post("/auth/logout", (_req, res) => {
    deleteSession(db, res.locals.sessionToken);
    clearSessionCookie(res, secureCookie);
    res.status(204).end();
  });

  router.get("/auth/me", (_req, res) => {
    res.json({ employee: toEmployeeResponse(res.locals.employee) });
  });

  router.put("/auth/password", jsonBody, async (req, res) => {
    const currentPassword = stringField(req.body, "currentPassword");
    const newPassword = stringField(req.body, "newPassword");
    const problem = passwordProblem(newPassword);
    if (problem) throw validationError(`newPassword ${problem}`);

    const { employee, sessionToken } = res.locals;
    const changed =
      (await verifyPassword(currentPassword, employee.passwordHash)) &&
      replacePassword(
        db,
        employee,
        await hashPassword(newPassword),
        sessionToken,
      );
    if (!changed) {
      throw new ApiError(
        400,
        "INVALID_CURRENT_PASSWORD",
        "Current password is wrong",
      );
    }
    res.status(204).end();
  });

  return router;
}
