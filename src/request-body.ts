import express, { type RequestHandler } from "express";
import { ApiError } from "./errors.ts";

const parseJson = express.json();

/** Parses a JSON body. Problems with the body itself become a validation error. */
export const jsonBody: RequestHandler = (req, res, next) => {
  parseJson(req, res, (error?: unknown) => {
    next(isClientError(error) ? validationError("Invalid JSON body") : error);
  });
};

export function validationError(message: string): ApiError {
  return new ApiError(400, "VALIDATION_ERROR", message);
}

/** Reads a string field from a parsed body, which can be any JSON or undefined. */
export function stringField(body: unknown, name: string): string {
  const value = (body as Record<string, unknown> | undefined)?.[name];
  if (typeof value !== "string") {
    throw validationError(`${name} must be a string`);
  }
  return value;
}

function isClientError(error: unknown): boolean {
  const status = (error as { status?: unknown } | undefined)?.status;
  return typeof status === "number" && status >= 400 && status < 500;
}
