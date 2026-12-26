import type { movements } from "../db/schema.ts";
import type { Employee } from "../employees/employee.ts";
import { fromThousandths } from "./product.ts";

type Movement = typeof movements.$inferSelect;
export type MovementType = Movement["type"];

/** Returns the rule that the trimmed note breaks, if any. */
export function noteProblem(note: string): string | undefined {
  return [...note].length <= 500
    ? undefined
    : "must have at most 500 characters";
}

/** The movement as the API shows it. */
export function toMovementResponse(
  movement: Movement,
  recordedBy: Pick<Employee, "id" | "username">,
) {
  const { id, type, quantity, note, recordedAt } = movement;
  return {
    id,
    type,
    // An issue is stored as a negative change, but shown as it was entered.
    quantity: fromThousandths(type === "issue" ? -quantity : quantity),
    note,
    recordedBy: { id: recordedBy.id, username: recordedBy.username },
    recordedAt: recordedAt.toISOString(),
  };
}
