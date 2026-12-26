import { hashPassword, passwordProblem } from "../auth/password.ts";
import type { Database } from "../db/database.ts";
import { employees } from "../db/schema.ts";
import { normalizeUsername, usernameProblem } from "./employee.ts";

export type FirstAdminSettings = {
  username: string | undefined;
  password: string | undefined;
};

/**
 * Creates the first admin if there are no employees, not even deactivated ones.
 * Otherwise ignores the settings. Throws if they are needed but invalid.
 */
export async function createFirstAdmin(
  db: Database,
  { username = "", password = "" }: FirstAdminSettings,
): Promise<void> {
  if (db.select().from(employees).limit(1).get()) return;

  checkVariable("ADMIN_USERNAME", usernameProblem(username));
  checkVariable("ADMIN_PASSWORD", passwordProblem(password));

  db.insert(employees)
    .values({
      username: normalizeUsername(username),
      passwordHash: await hashPassword(password),
      role: "admin",
      createdAt: new Date(),
    })
    .run();
}

function checkVariable(name: string, problem: string | undefined): void {
  if (problem) {
    throw new Error(
      `${name} ${problem}. It is needed to create the first admin.`,
    );
  }
}
