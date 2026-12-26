import type { Express } from "express";
import request from "supertest";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { employees } from "../src/db/schema.ts";
import { createFirstAdmin } from "../src/employees/first-admin.ts";
import { createTestDatabase } from "./test-database.ts";

const password = "correct horse battery";
const loginTime = new Date("2026-01-01T09:00:00Z");
const sevenDays = 604_800_000;
/** A well-formed hash that does not match `password`. */
const otherHash = `32768$8$3$c2FsdA$${"A".repeat(43)}`;

let database: ReturnType<typeof createTestDatabase>;
let app: Express;
let now: Date;

beforeEach(async () => {
  database = createTestDatabase();
  now = loginTime;
  app = createApp(database.db, { now: () => now, secureCookie: false });
  await createFirstAdmin(database.db, { username: "olena", password });
});

afterEach(() => {
  database.cleanup();
});

function login(credentials: object = { username: "olena", password }) {
  return request(app).post("/auth/login").send(credentials);
}

/** Returns the session cookie as a browser would send it back. */
async function logInAndGetCookie(): Promise<string> {
  const response = await login();
  return response.headers["set-cookie"]?.[0]?.split(";")[0] ?? "";
}

function getCurrentEmployee(cookie: string) {
  return request(app).get("/auth/me").set("Cookie", cookie);
}

const unauthenticated = {
  error: { code: "UNAUTHENTICATED", message: "Login required" },
};

it("logs in with the username in any letter case", async () => {
  const response = await login({ username: "OLENA", password });

  expect(response.status).toBe(200);
  expect(response.body.employee.username).toBe("olena");
});

it.each([
  ["an unknown username", { username: "taras", password }],
  ["a wrong password", { username: "olena", password: "wrong horse battery" }],
  ["a badly formed username", { username: "?", password }],
  ["a badly formed password", { username: "olena", password: "" }],
])("rejects login with %s without giving the reason", async (_case, body) => {
  const response = await login(body);

  expect(response.status).toBe(401);
  expect(response.body).toEqual({
    error: {
      code: "INVALID_CREDENTIALS",
      message: "Invalid username or password",
    },
  });
  expect(response.headers["set-cookie"]).toBeUndefined();
});

it("does not accept a lookalike character in the username", async () => {
  // The first employee is "olena", so give them a name with a "k".
  database.db.update(employees).set({ username: "kate" }).run();
  expect((await login({ username: "Kate", password })).status).toBe(200);

  // The Kelvin sign becomes a Latin "k" in lowercase.
  const response = await login({ username: "\u212Aate", password });

  expect(response.status).toBe(401);
});

it.each([
  ["malformed JSON", '{"username":'],
  ["a missing field", '{"username":"olena"}'],
  ["a field that is not a string", '{"username":"olena","password":1}'],
  ["a body that is not an object", "[]"],
  ["no body", ""],
])("returns 400 for login with %s", async (_case, body) => {
  const response = await request(app)
    .post("/auth/login")
    .type("json")
    .send(body);

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: { code: "VALIDATION_ERROR", message: expect.any(String) },
  });
});

it("sets a session cookie that lasts seven days", async () => {
  const response = await login();

  expect(response.headers["set-cookie"]).toHaveLength(1);
  const [value, ...attributes] =
    response.headers["set-cookie"]?.[0]?.split("; ") ?? [];
  expect(value).toMatch(/^session=[\w-]{43}$/);
  expect(attributes).toEqual(
    expect.arrayContaining([
      "HttpOnly",
      "SameSite=Strict",
      "Path=/",
      "Max-Age=604800",
    ]),
  );
  expect(attributes).not.toContain("Secure");
});

it("requires HTTPS for the cookie in production", async () => {
  app = createApp(database.db, { secureCookie: true });

  const response = await login();

  expect(response.headers["set-cookie"]?.[0]?.split("; ")).toContain("Secure");
});

it("returns the current employee for a valid session", async () => {
  const cookie = await logInAndGetCookie();

  const response = await getCurrentEmployee(`theme=dark; ${cookie}; lang=uk`);

  expect(response.status).toBe(200);
  expect(response.body).toEqual({
    employee: {
      id: expect.any(Number),
      username: "olena",
      role: "admin",
      active: true,
    },
  });
});

it.each([
  ["no cookie", ""],
  ["an unknown token", `session=${"a".repeat(43)}`],
  ["an empty token", "session="],
])("returns 401 with %s", async (_case, cookie) => {
  const response = await getCurrentEmployee(cookie);

  expect(response.status).toBe(401);
  expect(response.body).toEqual(unauthenticated);
});

it("ends the session exactly seven days after login, even if it was used", async () => {
  const cookie = await logInAndGetCookie();

  now = new Date(loginTime.getTime() + sevenDays / 2);
  expect((await getCurrentEmployee(cookie)).status).toBe(200);
  now = new Date(loginTime.getTime() + sevenDays - 1);
  expect((await getCurrentEmployee(cookie)).status).toBe(200);

  now = new Date(loginTime.getTime() + sevenDays);
  const response = await getCurrentEmployee(cookie);
  expect(response.status).toBe(401);
  expect(response.body).toEqual(unauthenticated);
});

it("keeps several sessions of one employee working", async () => {
  const phone = await logInAndGetCookie();
  const computer = await logInAndGetCookie();

  expect(phone).not.toBe(computer);
  expect((await getCurrentEmployee(phone)).status).toBe(200);
  expect((await getCurrentEmployee(computer)).status).toBe(200);
});

it("requires a session for unknown routes, but not for the health check", async () => {
  const unknown = await request(app).get("/unknown");

  expect(unknown.status).toBe(401);
  expect(unknown.body).toEqual(unauthenticated);
  expect((await request(app).get("/health")).status).toBe(200);
});

it("returns a JSON 404 for an unknown route with a session", async () => {
  const response = await request(app)
    .get("/unknown")
    .set("Cookie", await logInAndGetCookie());

  expect(response.status).toBe(404);
  expect(response.body).toEqual({
    error: { code: "NOT_FOUND", message: "Route not found" },
  });
});

// No endpoint changes employees yet, so these tests change the database directly.
it.each([
  ["is deactivated", { deactivatedAt: loginTime }],
  ["gets another password", { passwordHash: otherHash }],
])(
  "rejects login if the employee %s while the password is checked",
  async (_case, change) => {
    const pending = login().then((response) => response);
    await new Promise((resolve) => setTimeout(resolve, 20));
    database.db.update(employees).set(change).run();

    const response = await pending;

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("INVALID_CREDENTIALS");
    expect(response.headers["set-cookie"]).toBeUndefined();
  },
);

it("stores neither the password nor the token in plain text", async () => {
  const token = (await logInAndGetCookie()).replace("session=", "");

  const content = database.db.$client.serialize();

  expect(content.includes("olena")).toBe(true);
  expect(content.includes(password)).toBe(false);
  expect(content.includes(token)).toBe(false);
});
