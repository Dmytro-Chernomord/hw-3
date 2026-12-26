# 02: Record receipts and view history

Status: ready-for-agent

**Blocked by:** 01 (Add and view products)

**Spec:** `../spec.md` (stock, field rules, movement endpoints); `docs/adr/0002-stock-from-movements.md`

**What to build:** A storekeeper or an admin records a receipt, and the product's stock grows. Every logged-in employee can view the movements of a product, newest first and page by page, with who recorded each one and when. Stock is computed from the movements, not stored.

## Acceptance criteria

Receipts:

- [ ] `POST /products/:id/receipts` with `{"quantity":2.5,"note":" Invoice 17 "}` returns `201 {"movement":{...},"stock":2.5}` for both roles. The movement has an `id`, `type` `"receipt"`, `quantity` `2.5`, `note` `"Invoice 17"`, `recordedBy` with the `id` and `username` of the logged-in employee, and `recordedAt` as an ISO 8601 time from the server's clock.
- [ ] `recordedBy` and `recordedAt` in the request body have no effect.
- [ ] After receipts of 0.1 and 0.2 `kg`, the stock is exactly `0.3` in the receipt response, `GET /products` and `GET /products/:id`. The stock of other products does not change.
- [ ] `needsReorder` is `true` while the stock is below the minimum stock, and `false` when it is equal or higher.
- [ ] A missing, `null`, empty or blank `note` is returned as `null`. A note of 500 characters is accepted.
- [ ] `400 VALIDATION_ERROR` is returned, and nothing is recorded, for:
  - a missing `quantity`, or one that is not a number, is 0 or negative, or is above 1,000,000
  - a `quantity` that is fractional for `pcs`, or has more than three decimal places for `kg`, `l` or `m`
  - a `note` that is not a string or `null`, or is longer than 500 characters
- [ ] A quantity of 1,000,000 and of 0.001 `kg` is accepted.

History:

- [ ] `GET /products/:id/movements` returns `200 {"movements":[...],"nextBefore":...}` for both roles, newest first, in the same movement form and only for that product. A product without movements has an empty list and `nextBefore` `null`.
- [ ] It returns 50 movements by default and up to `limit`, which can be 1 to 200.
- [ ] Following `nextBefore` as `before` returns every movement exactly once. `nextBefore` is `null` on the last page, also when that page is exactly full.
- [ ] A `limit` that is 0, above 200 or not a whole number, or a malformed `before`, returns `400 VALIDATION_ERROR`.
- [ ] A movement still shows its author after the employee is deactivated.
- [ ] `PUT`, `PATCH` and `DELETE` on `/products/:id/movements/:movementId` return `404 NOT_FOUND`, also for an admin, and the history does not change.

Both:

- [ ] An unknown or malformed product id returns `404 NOT_FOUND`.
- [ ] Both endpoints return `401 UNAUTHENTICATED` without a session.
- [ ] The README describes both endpoints.
- [ ] `npm run check` passes, with tests for the criteria above through the HTTP API.
