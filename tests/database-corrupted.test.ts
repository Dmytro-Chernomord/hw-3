import { writeFileSync } from "node:fs";
import request from "supertest";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createApp } from "../src/app.ts";
import { createTestDatabase } from "./test-database.ts";

let database: ReturnType<typeof createTestDatabase>;

beforeAll(() => {
  database = createTestDatabase();
});

afterAll(() => {
  vi.restoreAllMocks();
  database.cleanup();
});

it("GET /health returns 503 when the database file is damaged while the server runs", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const app = createApp(database.db);
  expect((await request(app).get("/health")).status).toBe(200);

  writeFileSync(database.db.$client.name, "not a database ".repeat(1000));
  const response = await request(app).get("/health");

  expect(response.status).toBe(503);
  expect(response.body).toEqual({ status: "error" });
});
