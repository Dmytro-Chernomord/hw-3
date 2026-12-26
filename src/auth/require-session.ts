import type { RequestHandler } from "express";
import type { Database } from "../db/database.ts";
import type { Employee } from "../employees/employee.ts";
import { ApiError } from "../errors.ts";
import { readSessionToken } from "./session-cookie.ts";
import { findSessionEmployee } from "./sessions.ts";

declare global {
  namespace Express {
    interface Locals {
      /** The logged-in employee. Set for every route after `requireSession`. */
      employee: Employee;
      /** The token of the current session. Set together with `employee`. */
      sessionToken: string;
    }
  }
}

export function requireSession(db: Database, now: () => Date): RequestHandler {
  return (req, res, next) => {
    const token = readSessionToken(req);
    const employee = token && findSessionEmployee(db, token, now());
    if (!token || !employee) {
      throw unauthenticated();
    }
    res.locals.employee = employee;
    res.locals.sessionToken = token;
    next();
  };
}

export function unauthenticated(): ApiError {
  return new ApiError(401, "UNAUTHENTICATED", "Login required");
}
