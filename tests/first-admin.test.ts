import request from "supertest";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { employees } from "../src/db/schema.ts";
import { createFirstAdmin } from "../src/employees/first-admin.ts";
import { createTestDatabase } from "./test-database.ts";

let database: ReturnType<typeof createTestDatabase>;

beforeEach(() => {
  database = createTestDatabase();
});

afterEach(() => {
  database.cleanup();
});

function login(username: string, password: string) {
  return request(createApp(database.db))
    .post("/auth/login")
    .send({ username, password });
}

it("creates an admin who can log in when there are no employees", async () => {
  await createFirstAdmin(database.db, {
    username: "Olena",
    password: "correct horse battery",
  });

  const response = await login("olena", "correct horse battery");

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

it("ignores the settings when an employee exists", async () => {
  const original = { username: "olena", password: "correct horse battery" };
  const changed = { username: "taras", password: "another long password" };
  await createFirstAdmin(database.db, original);

  await createFirstAdmin(database.db, changed);
  await createFirstAdmin(database.db, {
    username: undefined,
    password: undefined,
  });

  expect((await login(original.username, original.password)).status).toBe(200);
  expect((await login(changed.username, changed.password)).status).toBe(401);
});

it("creates no admin when all employees are deactivated", async () => {
  await createFirstAdmin(database.db, {
    username: "olena",
    password: "correct horse battery",
  });
  // No endpoint deactivates employees yet.
  database.db.update(employees).set({ deactivatedAt: new Date() }).run();

  await createFirstAdmin(database.db, {
    username: "taras",
    password: "another long password",
  });

  expect((await login("taras", "another long password")).status).toBe(401);
});

it.each([
  ["a missing username", undefined],
  ["a short username", "ab"],
  ["a long username", "a".repeat(33)],
  ["a username with other characters", "олена"],
])("fails with %s when there are no employees", async (_case, username) => {
  await expect(
    createFirstAdmin(database.db, {
      username,
      password: "correct horse battery",
    }),
  ).rejects.toThrow("ADMIN_USERNAME must have 3 to 32 characters");
});

it.each([
  ["a missing password", undefined],
  ["a short password", "elevenchars"],
])(
  "fails with %s when there are no employees, without printing it",
  async (_case, password) => {
    const error = await createFirstAdmin(database.db, {
      username: "olena",
      password,
    }).catch((error: Error) => error);

    expect(error).toBeInstanceOf(Error);
    expect(String(error)).toContain(
      "ADMIN_PASSWORD must have at least 12 characters",
    );
    expect(String(error)).not.toContain("elevenchars");
  },
);
