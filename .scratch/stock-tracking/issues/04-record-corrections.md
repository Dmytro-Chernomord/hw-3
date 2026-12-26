# 04: Record corrections

Status: ready-for-agent

**Blocked by:** 03 (Record issues)

**Spec:** `../spec.md` (stock, field rules, movement endpoints, errors)

**What to build:** An admin makes up for an earlier error with a correction: a signed difference and a note that explains it. The earlier movement stays as it is. Stock can never be negative, so a correction that would make it negative is rejected and leaves no trace.

## Acceptance criteria

- [ ] With a stock of 10 `kg`, `POST /products/:id/corrections` as an admin with `{"quantity":-2.5,"note":"Receipt entered twice"}` returns `201 {"movement":{...},"stock":7.5}`. The movement has `type` `"correction"`, `quantity` `-2.5` and the note.
- [ ] A positive quantity raises the stock, also for a product without movements.
- [ ] `GET /products` and `GET /products/:id` show the new stock. `GET /products/:id/movements` shows the correction first, with the sign of its quantity, and the earlier movements unchanged.
- [ ] A correction of exactly minus the whole stock succeeds, and the stock is `0`.
- [ ] A correction that would take the stock to -0.001 `kg`, or to minus one piece, returns `409 INSUFFICIENT_STOCK`. The stock and the history do not change.
- [ ] `400 VALIDATION_ERROR` is returned, and nothing is recorded, for:
  - a `note` that is missing, `null`, not a string, empty after trimming or longer than 500 characters
  - a `quantity` that is missing, not a number, 0, below -1,000,000 or above 1,000,000
  - a `quantity` that is fractional for `pcs`, or has more than three decimal places for `kg`, `l` or `m`
- [ ] The endpoint returns `403 FORBIDDEN` for a storekeeper, and nothing is recorded.
- [ ] An unknown or malformed product id returns `404 NOT_FOUND`.
- [ ] The endpoint returns `401 UNAUTHENTICATED` without a session.
- [ ] The README describes the endpoint.
- [ ] `npm run check` passes, with tests for the criteria above through the HTTP API.
