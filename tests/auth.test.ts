import type { Express } from "express";
import request, { type Response } from "supertest";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { employees, sessions } from "../src/db/schema.ts";
import { createFirstAdmin } from "../src/employees/first-admin.ts";
import { createTestDatabase } from "./test-database.ts";

const password = "correct horse battery";
const newPassword = "brand new staple";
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
function sessionCookie(response: Response): string {
  return response.headers["set-cookie"]?.[0]?.split(";")[0] ?? "";
}

async function logInAndGetCookie(): Promise<string> {
  return sessionCookie(await login());
}

function getCurrentEmployee(cookie: string) {
  return request(app).get("/auth/me").set("Cookie", cookie);
}

function logOut(cookie: string) {
  return request(app).post("/auth/logout").set("Cookie", cookie);
}

function changePassword(
  cookie: string,
  body: string | object = {
    currentPassword: password,
    newPassword,
  },
) {
  return request(app)
    .put("/auth/password")
    .set("Cookie", cookie)
    .type("json")
    .send(body);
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

it("replaces the session whose cookie is sent with a successful login", async () => {
  const oldCookie = await logInAndGetCookie();

  const response = await login().set("Cookie", oldCookie);

  expect(response.status).toBe(200);
  const newCookie = sessionCookie(response);
  expect(newCookie).not.toBe(oldCookie);
  expect((await getCurrentEmployee(newCookie)).status).toBe(200);
  expect((await getCurrentEmployee(oldCookie)).status).toBe(401);
});

it("keeps the session whose cookie is sent with a failed login", async () => {
  const cookie = await logInAndGetCookie();

  const response = await login({
    username: "olena",
    password: "wrong horse battery",
  }).set("Cookie", cookie);

  expect(response.status).toBe(401);
  expect((await getCurrentEmployee(cookie)).status).toBe(200);
});

it("ends only the current session on logout and clears the cookie", async () => {
  const phone = await logInAndGetCookie();
  const computer = await logInAndGetCookie();

  const response = await logOut(phone);

  expect(response.status).toBe(204);
  expect(response.headers["set-cookie"]).toHaveLength(1);
  const [value, ...attributes] =
    response.headers["set-cookie"]?.[0]?.split("; ") ?? [];
  expect(value).toBe("session=");
  expect(attributes).toEqual(
    expect.arrayContaining(["Path=/", "Expires=Thu, 01 Jan 1970 00:00:00 GMT"]),
  );
  const afterLogout = await getCurrentEmployee(phone);
  expect(afterLogout.status).toBe(401);
  expect(afterLogout.body).toEqual(unauthenticated);
  expect((await getCurrentEmployee(computer)).status).toBe(200);
});

it("returns 401 for logout without a valid session", async () => {
  const cookie = await logInAndGetCookie();
  await logOut(cookie);

  for (const invalid of ["", cookie]) {
    const response = await logOut(invalid);

    expect(response.status).toBe(401);
    expect(response.body).toEqual(unauthenticated);
  }
});

it("replaces the old password with the new one", async () => {
  const response = await changePassword(await logInAndGetCookie());

  expect(response.status).toBe(204);
  const withNew = await login({ username: "olena", password: newPassword });
  expect(withNew.status).toBe(200);
  expect((await login()).status).toBe(401);
});

it("ends only the employee's other sessions on a password change", async () => {
  await request(app)
    .post("/employees")
    .set("Cookie", await logInAndGetCookie())
    .send({ username: "taras", password, role: "storekeeper" });
  const taras = sessionCookie(await login({ username: "taras", password }));
  const phone = await logInAndGetCookie();
  const computer = await logInAndGetCookie();

  expect((await changePassword(phone)).status).toBe(204);

  expect((await getCurrentEmployee(phone)).status).toBe(200);
  expect((await getCurrentEmployee(computer)).status).toBe(401);
  expect((await getCurrentEmployee(taras)).status).toBe(200);
});

it("changes nothing on a password change with a wrong current password", async () => {
  const phone = await logInAndGetCookie();
  const computer = await logInAndGetCookie();

  const response = await changePassword(phone, {
    currentPassword: "wrong horse battery",
    newPassword,
  });

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: { code: "INVALID_CURRENT_PASSWORD", message: expect.any(String) },
  });
  expect((await getCurrentEmployee(phone)).status).toBe(200);
  expect((await getCurrentEmployee(computer)).status).toBe(200);
  expect((await login()).status).toBe(200);
});

it.each([
  [
    "a new password of 11 characters",
    { currentPassword: password, newPassword: "a".repeat(11) },
  ],
  ["no current password", { newPassword }],
  ["no new password", { currentPassword: password }],
  ["malformed JSON", '{"currentPassword":'],
])("returns 400 for a password change with %s", async (_case, body) => {
  const response = await changePassword(await logInAndGetCookie(), body);

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: { code: "VALIDATION_ERROR", message: expect.any(String) },
  });
  expect((await login()).status).toBe(200);
});

it("accepts a new password of 12 characters", async () => {
  const response = await changePassword(await logInAndGetCookie(), {
    currentPassword: password,
    newPassword: "a".repeat(12),
  });

  expect(response.status).toBe(204);
});

it("returns 401 for a password change without a session", async () => {
  const response = await changePassword("");

  expect(response.status).toBe(401);
  expect(response.body).toEqual(unauthenticated);
  expect((await login()).status).toBe(200);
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

// A direct database change lands while the password is still being checked.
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

it("saves only one of two simultaneous password changes", async () => {
  const changes = [
    { cookie: await logInAndGetCookie(), candidate: "first new password" },
    { cookie: await logInAndGetCookie(), candidate: "second new password" },
  ];

  const results = await Promise.all(
    changes.map(async ({ cookie, candidate }) => {
      const body = { currentPassword: password, newPassword: candidate };
      return { candidate, response: await changePassword(cookie, body) };
    }),
  );

  const saved = results.filter(({ response }) => response.status === 204);
  const rejected = results.filter(({ response }) => response.status !== 204);
  expect(saved).toHaveLength(1);
  expect(rejected[0]?.response.status).toBe(400);
  expect(rejected[0]?.response.body.error.code).toBe(
    "INVALID_CURRENT_PASSWORD",
  );
  const username = "olena";
  expect(
    (await login({ username, password: saved[0]?.candidate })).status,
  ).toBe(200);
  expect(
    (await login({ username, password: rejected[0]?.candidate })).status,
  ).toBe(401);
});

it("does not change the password if the employee is deactivated meanwhile", async () => {
  const cookie = await logInAndGetCookie();
  const pending = changePassword(cookie).then((response) => response);
  await new Promise((resolve) => setTimeout(resolve, 20));
  database.db.update(employees).set({ deactivatedAt: loginTime }).run();

  const response = await pending;
  expect(response.status).toBe(400);
  expect(response.body.error.code).toBe("INVALID_CURRENT_PASSWORD");

  // A deactivated employee cannot log in, so reactivate them to check.
  database.db.update(employees).set({ deactivatedAt: null }).run();
  expect((await login()).status).toBe(200);
});

// Expired tokens return 401 anyway, so only the database shows the deletion.
it("deletes the expired sessions of all employees on a successful login only", async () => {
  const [olena] = database.db.select().from(employees).all();
  if (!olena) throw new Error("The first admin is missing");
  const { id: _id, ...copy } = olena;
  database.db
    .insert(employees)
    .values({ ...copy, username: "taras" })
    .run();
  await login();
  await login({ username: "taras", password });
  now = new Date(loginTime.getTime() + 1);
  const validCookie = await logInAndGetCookie();
  now = new Date(loginTime.getTime() + sevenDays);

  await login({ username: "olena", password: "wrong horse battery" });
  expect(database.db.select().from(sessions).all()).toHaveLength(3);

  await login();
  expect(database.db.select().from(sessions).all()).toHaveLength(2);
  expect((await getCurrentEmployee(validCookie)).status).toBe(200);
});

it("stores neither the password nor the token in plain text", async () => {
  const token = (await logInAndGetCookie()).replace("session=", "");

  const content = database.db.$client.serialize();

  expect(content.includes("olena")).toBe(true);
  expect(content.includes(password)).toBe(false);
  expect(content.includes(token)).toBe(false);
});
