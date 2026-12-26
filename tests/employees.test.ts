import type { Express } from "express";
import request from "supertest";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { createFirstAdmin } from "../src/employees/first-admin.ts";
import { createTestDatabase } from "./test-database.ts";

const olena = { username: "olena", password: "correct horse battery" };
const taras = {
  username: "taras",
  password: "another long password",
  role: "storekeeper",
};
const newPassword = "a brand new password";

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

async function addAndGetId(body: object): Promise<number> {
  const response = await addEmployee(body);
  expect(response.status).toBe(201);
  return response.body.employee.id;
}

function deactivate(id: number | string, cookie = adminCookie) {
  return request(app).post(`/employees/${id}/deactivate`).set("Cookie", cookie);
}

function resetPassword(
  id: number | string,
  body: string | object,
  cookie = adminCookie,
) {
  return request(app)
    .put(`/employees/${id}/password`)
    .set("Cookie", cookie)
    .type("json")
    .send(body);
}

async function loginStatus(username: string, password: string) {
  const response = await request(app)
    .post("/auth/login")
    .send({ username, password });
  return response.status;
}

function getCurrentEmployee(cookie: string) {
  return request(app).get("/auth/me").set("Cookie", cookie);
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
  const id = await addAndGetId(taras);
  expect((await deactivate(id)).status).toBe(204);

  const response = await listEmployees();

  expect(response.body.employees).toEqual([
    expect.objectContaining({ username: "olena", active: true }),
    expect.objectContaining({ username: "taras", active: false }),
  ]);
});

it("forbids a storekeeper to manage employees", async () => {
  const id = await addAndGetId(taras);
  const cookie = await logIn(taras);

  for (const response of [
    await listEmployees(cookie),
    await deactivate(id, cookie),
    await resetPassword(id, { password: newPassword }, cookie),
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
    await deactivate(1, ""),
    await resetPassword(1, { password: newPassword }, ""),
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

it("ends all sessions of a deactivated employee and no others", async () => {
  const id = await addAndGetId(taras);
  const phone = await logIn(taras);
  const computer = await logIn(taras);

  expect((await deactivate(id)).status).toBe(204);

  for (const cookie of [phone, computer]) {
    const response = await getCurrentEmployee(cookie);
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHENTICATED");
  }
  expect((await getCurrentEmployee(adminCookie)).status).toBe(200);
});

it("returns 204 for a repeated deactivation", async () => {
  const id = await addAndGetId(taras);
  await deactivate(id);

  expect((await deactivate(id)).status).toBe(204);
});

it("rejects login of a deactivated employee like a wrong password", async () => {
  const id = await addAndGetId(taras);
  const { username, password } = taras;
  const wrongPassword = await request(app)
    .post("/auth/login")
    .send({ username, password: "wrong long password" });
  await deactivate(id);

  const response = await request(app)
    .post("/auth/login")
    .send({ username, password });

  expect(response.status).toBe(401);
  expect(response.body.error.code).toBe("INVALID_CREDENTIALS");
  expect(response.body).toEqual(wrongPassword.body);
  expect(response.headers["set-cookie"]).toBeUndefined();
});

it("keeps the username of a deactivated employee taken", async () => {
  await deactivate(await addAndGetId(taras));

  const response = await addEmployee(taras);

  expect(response.status).toBe(409);
  expect(response.body.error.code).toBe("USERNAME_TAKEN");
});

it("lets an admin deactivate another admin", async () => {
  const kateryna = { ...taras, username: "kateryna", role: "admin" };
  const id = await addAndGetId(kateryna);
  const cookie = await logIn(kateryna);

  expect((await deactivate(id)).status).toBe(204);

  expect((await listEmployees(cookie)).status).toBe(401);
});

it("does not let an admin deactivate themselves", async () => {
  const { id } = (await getCurrentEmployee(adminCookie)).body.employee;

  const response = await deactivate(id);

  expect(response.status).toBe(409);
  expect(response.body).toEqual({
    error: { code: "CANNOT_DEACTIVATE_SELF", message: expect.any(String) },
  });
  const current = await getCurrentEmployee(adminCookie);
  expect(current.status).toBe(200);
  expect(current.body.employee.active).toBe(true);
});

it.each([
  "999999",
  "9".repeat(30),
  "abc",
  "1.5",
  "-1",
  "0x2",
  "2e0",
  "%20",
  // Not valid URL encoding.
  "%zz",
])("returns 404 for deactivating an employee with the id %j", async (id) => {
  // Has the id 2, which "0x2" and "2e0" must not match.
  expect(await addAndGetId(taras)).toBe(2);

  const response = await deactivate(id);

  expect(response.status).toBe(404);
  expect(response.body).toEqual({
    error: { code: "NOT_FOUND", message: expect.any(String) },
  });
  expect((await listEmployees()).body.employees).toEqual([
    expect.objectContaining({ username: "olena", active: true }),
    expect.objectContaining({ username: "taras", active: true }),
  ]);
});

it("replaces an employee's old password on a reset", async () => {
  const id = await addAndGetId(taras);

  const response = await resetPassword(id, { password: newPassword });

  expect(response.status).toBe(204);
  expect(await loginStatus("taras", newPassword)).toBe(200);
  expect(await loginStatus("taras", taras.password)).toBe(401);
});

it("ends all sessions of the employee on a reset and no others", async () => {
  const id = await addAndGetId(taras);
  const anna = { ...taras, username: "anna" };
  await addEmployee(anna);
  const phone = await logIn(taras);
  const computer = await logIn(taras);
  const annaCookie = await logIn(anna);

  const response = await resetPassword(id, { password: newPassword });

  expect(response.status).toBe(204);
  for (const cookie of [phone, computer]) {
    const current = await getCurrentEmployee(cookie);
    expect(current.status).toBe(401);
    expect(current.body.error.code).toBe("UNAUTHENTICATED");
  }
  for (const cookie of [annaCookie, adminCookie]) {
    expect((await getCurrentEmployee(cookie)).status).toBe(200);
  }
});

it("resets the password of a deactivated employee without reactivating them", async () => {
  const id = await addAndGetId(taras);
  await deactivate(id);

  const response = await resetPassword(id, { password: newPassword });

  expect(response.status).toBe(204);
  expect((await listEmployees()).body.employees).toEqual([
    expect.objectContaining({ username: "olena", active: true }),
    expect.objectContaining({ username: "taras", active: false }),
  ]);
  expect(await loginStatus("taras", newPassword)).toBe(401);
  expect(await loginStatus("taras", taras.password)).toBe(401);
});

it("does not let an admin reset their own password", async () => {
  const { id } = (await getCurrentEmployee(adminCookie)).body.employee;

  const response = await resetPassword(id, { password: newPassword });

  expect(response.status).toBe(409);
  expect(response.body).toEqual({
    error: { code: "CANNOT_RESET_OWN_PASSWORD", message: expect.any(String) },
  });
  expect((await getCurrentEmployee(adminCookie)).status).toBe(200);
  expect(await loginStatus("olena", olena.password)).toBe(200);
  expect(await loginStatus("olena", newPassword)).toBe(401);
});

it.each([
  ["a short password", { password: "elevenchars" }],
  ["a missing password", {}],
  ["malformed JSON", '{"password":'],
])("changes nothing on a reset with %s", async (_case, body) => {
  const id = await addAndGetId(taras);
  const cookie = await logIn(taras);

  const response = await resetPassword(id, body);

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: { code: "VALIDATION_ERROR", message: expect.any(String) },
  });
  expect((await getCurrentEmployee(cookie)).status).toBe(200);
  expect(await loginStatus("taras", taras.password)).toBe(200);
});

it.each(["999999", "abc"])(
  "returns 404 for resetting the password of an employee with the id %j",
  async (id) => {
    const response = await resetPassword(id, { password: newPassword });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: { code: "NOT_FOUND", message: expect.any(String) },
    });
  },
);

it("does not reset a password if the admin is deactivated meanwhile", async () => {
  const kateryna = { ...taras, username: "kateryna", role: "admin" };
  const katerynaId = await addAndGetId(kateryna);
  const tarasId = await addAndGetId(taras);
  const cookie = await logIn(kateryna);
  const tarasCookie = await logIn(taras);

  // The deactivation lands while the new password is being hashed.
  const pending = resetPassword(
    tarasId,
    { password: newPassword },
    cookie,
  ).then((response) => response);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect((await deactivate(katerynaId)).status).toBe(204);
  const response = await pending;

  expect(response.status).toBe(401);
  expect(response.body.error.code).toBe("UNAUTHENTICATED");
  expect((await getCurrentEmployee(tarasCookie)).status).toBe(200);
  expect(await loginStatus("taras", taras.password)).toBe(200);
});

it("does not add an employee if the admin is deactivated meanwhile", async () => {
  const kateryna = { ...taras, username: "kateryna", role: "admin" };
  const id = await addAndGetId(kateryna);
  const cookie = await logIn(kateryna);

  // The deactivation lands while the new employee's password is being hashed.
  const pending = addEmployee(taras, cookie).then((response) => response);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect((await deactivate(id)).status).toBe(204);
  const response = await pending;

  expect(response.status).toBe(401);
  expect(response.body.error.code).toBe("UNAUTHENTICATED");
  expect((await listEmployees()).body.employees).toEqual([
    expect.objectContaining({ username: "olena" }),
    expect.objectContaining({ username: "kateryna" }),
  ]);
});
