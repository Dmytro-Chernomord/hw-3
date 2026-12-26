import request from "supertest";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { createTestDatabase } from "./test-database.ts";

let database: ReturnType<typeof createTestDatabase>;

beforeAll(() => {
  database = createTestDatabase();
});

afterAll(() => {
  database.cleanup();
});

it("GET /health returns 200 when the database is available", async () => {
  const response = await request(createApp(database.db)).get("/health");

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ status: "ok" });
});

it("returns a JSON 404 for an unknown route", async () => {
  const response = await request(createApp(database.db)).get("/unknown");

  expect(response.status).toBe(404);
  expect(response.body).toEqual({
    error: { code: "NOT_FOUND", message: "Route not found" },
  });
});
