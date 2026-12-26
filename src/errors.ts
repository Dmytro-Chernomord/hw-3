import type { ErrorRequestHandler, RequestHandler } from "express";

/** An expected error. The client gets its status, code and message. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const notFoundHandler: RequestHandler = () => {
  throw routeNotFound();
};

function routeNotFound(): ApiError {
  return new ApiError(404, "NOT_FOUND", "Route not found");
}

// Express recognizes an error handler by its four parameters.
export const errorHandler: ErrorRequestHandler = (cause, _req, res, next) => {
  // Express throws a URIError with a status if a path parameter is not valid
  // URL encoding.
  const error =
    cause instanceof URIError && "status" in cause ? routeNotFound() : cause;
  if (error instanceof ApiError && !res.headersSent) {
    res
      .status(error.status)
      .json({ error: { code: error.code, message: error.message } });
    return;
  }
  console.error("Unexpected error:", error);
  if (res.headersSent) {
    next(error);
    return;
  }
  res.status(500).json({
    error: { code: "INTERNAL_ERROR", message: "Internal server error" },
  });
};
