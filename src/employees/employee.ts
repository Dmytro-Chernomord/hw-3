import type { employees } from "../db/schema.ts";

export type Employee = typeof employees.$inferSelect;

/** Returns the rule that the username breaks, if any. */
export function usernameProblem(username: string): string | undefined {
  return /^[A-Za-z0-9._-]{3,32}$/.test(username)
    ? undefined
    : "must have 3 to 32 characters: Latin letters, digits, '.', '_' or '-'";
}

/** The form in which usernames are stored and compared. */
export function normalizeUsername(username: string): string {
  return username.toLowerCase();
}

/** The employee as the API shows it, without the password hash. */
export function toEmployeeResponse(employee: Employee) {
  return {
    id: employee.id,
    username: employee.username,
    role: employee.role,
    active: employee.deactivatedAt === null,
  };
}
