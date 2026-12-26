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

/** Whether the body has the field. A field that is null counts as present. */
export function hasField(body: unknown, name: string): boolean {
  return field(body, name) !== undefined;
}

/** Reads a string field from a parsed body, which can be any JSON or undefined. */
export function stringField(body: unknown, name: string): string {
  const value = field(body, name);
  if (typeof value !== "string") {
    throw validationError(`${name} must be a string`);
  }
  return value;
}

/** Reads a string field that can be null. A missing field counts as null. */
export function nullableStringField(
  body: unknown,
  name: string,
): string | null {
  const value = field(body, name) ?? null;
  if (value !== null && typeof value !== "string") {
    throw validationError(`${name} must be a string or null`);
  }
  return value;
}

export function numberField(body: unknown, name: string): number {
  const value = field(body, name);
  if (typeof value !== "number") {
    throw validationError(`${name} must be a number`);
  }
  return value;
}

/** Reads a number field that can be null. A missing field counts as null. */
export function nullableNumberField(
  body: unknown,
  name: string,
): number | null {
  const value = field(body, name) ?? null;
  if (value !== null && typeof value !== "number") {
    throw validationError(`${name} must be a number or null`);
  }
  return value;
}

/** Rejects the request if the field breaks a rule. */
export function checkField(name: string, problem: string | undefined): void {
  if (problem) throw validationError(`${name} ${problem}`);
}

function field(body: unknown, name: string): unknown {
  return (body as Record<string, unknown> | undefined)?.[name];
}

function isClientError(error: unknown): boolean {
  const status = (error as { status?: unknown } | undefined)?.status;
  return typeof status === "number" && status >= 400 && status < 500;
}
