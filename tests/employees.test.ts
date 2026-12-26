import { eq } from "drizzle-orm";
import type { Express } from "express";
import request from "supertest";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { employees } from "../src/db/schema.ts";
import { createFirstAdmin } from "../src/employees/first-admin.ts";
import { createTestDatabase } from "./test-database.ts";

const olena = { username: "olena", password: "correct horse battery" };
const taras = {
  username: "taras",
  password: "another long password",
  role: "storekeeper",
};

let database: ReturnType<typeof createTestDatabase>;
let app: Express;
let adminCookie: string;

beforeEach(async () => {
  database = createTestDatabase();
  app = createApp(database.db);
  await createFirstAdmin(database.db, olena);
  adminCookie = await logIn(olena);
});

afterEach(() => {
  database.cleanup();
});

/** Returns the session cookie as a browser would send it back. */
async function logIn(credentials: { username: string; password: string }) {
  const { username, password } = credentials;
  const response = await request(app)
    .post("/auth/login")
    .send({ username, password });
  expect(response.status).toBe(200);
  return response.headers["set-cookie"]?.[0]?.split(";")[0] ?? "";
}

function addEmployee(body: string | object, cookie = adminCookie) {
  return request(app)
    .post("/employees")
    .set("Cookie", cookie)
    .type("json")
    .send(body);
}

function listEmployees(cookie = adminCookie) {
  return request(app).get("/employees").set("Cookie", cookie);
}

it("lists all employees ordered by id", async () => {
  // Alphabetical order would differ from the order of ids.
  await addEmployee(taras);
  await addEmployee({ ...taras, username: "anna", role: "admin" });

  const response = await listEmployees();

  expect(response.status).toBe(200);
  const id = expect.any(Number);
  expect(response.body).toEqual({
    employees: [
      { id, username: "olena", role: "admin", active: true },
      { id, username: "taras", role: "storekeeper", active: true },
      { id, username: "anna", role: "admin", active: true },
    ],
  });
  const ids = response.body.employees.map(
    (employee: { id: number }) => employee.id,
  );
  expect(ids).toEqual(ids.toSorted((a: number, b: number) => a - b));
});

it("lists a deactivated employee as not active", async () => {
  await addEmployee(taras);
  // No endpoint deactivates employees yet.
  database.db
    .update(employees)
    .set({ deactivatedAt: new Date() })
    .where(eq(employees.username, "taras"))
    .run();

  const response = await listEmployees();

  expect(response.body.employees).toEqual([
    expect.objectContaining({ username: "olena", active: true }),
    expect.objectContaining({ username: "taras", active: false }),
  ]);
});

it("forbids a storekeeper to manage employees", async () => {
  await addEmployee(taras);
  const cookie = await logIn(taras);

  for (const response of [
    await listEmployees(cookie),
    await addEmployee({ ...taras, username: "anna" }, cookie),
    // The role is checked before the body.
    await addEmployee('{"username":', cookie),
  ]) {
    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      error: { code: "FORBIDDEN", message: expect.any(String) },
    });
  }
  expect((await listEmployees()).body.employees).toHaveLength(2);
});

it("requires a session to manage employees", async () => {
  for (const response of [
    await listEmployees(""),
    await addEmployee(taras, ""),
  ]) {
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHENTICATED");
  }
});

it("adds an employee who can log in at once", async () => {
  const response = await addEmployee(taras);

  expect(response.status).toBe(201);
  expect(response.body).toEqual({
    employee: {
      id: expect.any(Number),
      username: "taras",
      role: "storekeeper",
      active: true,
    },
  });
  const current = await request(app)
    .get("/auth/me")
    .set("Cookie", await logIn(taras));
  expect(current.status).toBe(200);
  expect(current.body).toEqual(response.body);
});

it("lets an added admin add another employee", async () => {
  const kateryna = { ...taras, username: "kateryna", role: "admin" };
  const added = await addEmployee(kateryna);
  expect(added.body.employee.role).toBe("admin");

  const response = await addEmployee(taras, await logIn(kateryna));

  expect(response.status).toBe(201);
});

it.each([
  ["a short username", { ...taras, username: "ab" }],
  ["a long username", { ...taras, username: "a".repeat(33) }],
  ["other characters in the username", { ...taras, username: "тарас" }],
  ["a short password", { ...taras, password: "elevenchars" }],
  ["an unknown role", { ...taras, role: "manager" }],
  ["a missing username", { ...taras, username: undefined }],
  ["a missing password", { ...taras, password: undefined }],
  ["a missing role", { ...taras, role: undefined }],
  ["malformed JSON", '{"username":'],
  ["no body", ""],
])("returns 400 for adding an employee with %s", async (_case, body) => {
  const response = await addEmployee(body);

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: { code: "VALIDATION_ERROR", message: expect.any(String) },
  });
});

it("returns the username in lowercase", async () => {
  const response = await addEmployee({ ...taras, username: "TaRaS" });

  expect(response.status).toBe(201);
  expect(response.body.employee.username).toBe("taras");
});

it.each(["taras", "TARAS"])(
  "returns 409 for the username %s if taras exists",
  async (username) => {
    await addEmployee(taras);

    const response = await addEmployee({ ...taras, username });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: { code: "USERNAME_TAKEN", message: expect.any(String) },
    });
  },
);

it("adds only one of two employees with the same username added at once", async () => {
  const responses = await Promise.all([addEmployee(taras), addEmployee(taras)]);

  expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
});

it.each([
  ["the shortest username", { ...taras, username: "t.s" }],
  ["the longest username", { ...taras, username: "t_-4".repeat(8) }],
  ["the shortest password", { ...taras, password: "twelve chars" }],
])("adds an employee with %s", async (_case, body) => {
  expect((await addEmployee(body)).status).toBe(201);
});
