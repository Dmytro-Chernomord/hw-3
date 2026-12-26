import request from "supertest";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { createApp } from "../src/app.ts";
import { createTestDatabase } from "./test-database.ts";

let database: ReturnType<typeof createTestDatabase>;

beforeAll(() => {
  database = createTestDatabase();
  database.db.$client.close();
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(() => {
  database.cleanup();
});

it("GET /health returns 503 without details", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});

  const response = await request(createApp(database.db)).get("/health");

  expect(response.status).toBe(503);
  expect(response.body).toEqual({ status: "error" });
  expect(log).toHaveBeenCalledOnce();
});

it("returns a JSON 500 without details for an unexpected error", async () => {
  // No route can fail unexpectedly yet, so make the health check's logging throw.
  vi.spyOn(console, "error")
    .mockImplementationOnce(() => {
      throw new Error("secret detail");
    })
    .mockImplementation(() => {});

  const response = await request(createApp(database.db)).get("/health");

  expect(response.status).toBe(500);
  expect(response.body).toEqual({
    error: { code: "INTERNAL_ERROR", message: "Internal server error" },
  });
});
