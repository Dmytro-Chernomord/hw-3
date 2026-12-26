import type { RequestHandler } from "express";
import { ApiError } from "../errors.ts";

/** Must run after `requireSession`, which sets the employee. */
export const requireAdmin: RequestHandler = (_req, res, next) => {
  if (res.locals.employee.role !== "admin") {
    throw new ApiError(403, "FORBIDDEN", "Admin role required");
  }
  next();
};
