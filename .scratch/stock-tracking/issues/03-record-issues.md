# 03: Record issues

Status: ready-for-agent

**Blocked by:** 02 (Record receipts and view history)

**Spec:** `../spec.md` (stock, field rules, movement endpoints, errors)

**What to build:** A storekeeper or an admin records an issue when goods leave the warehouse for any reason, and the product's stock falls. Stock can never be negative: an issue larger than the stock is rejected and leaves no trace.

## Acceptance criteria

- [ ] With a stock of 10 `kg`, `POST /products/:id/issues` with `{"quantity":2.5,"note":"Sold"}` returns `201 {"movement":{...},"stock":7.5}` for both roles. The movement has `type` `"issue"` and the positive `quantity` `2.5`.
- [ ] `GET /products` and `GET /products/:id` show the new stock, and `GET /products/:id/movements` shows the issue first, with its author and time.
- [ ] An issue of exactly the whole stock succeeds, and the stock is `0`.
- [ ] After receipts of 0.1 and 0.2 `kg`, an issue of 0.3 succeeds, and the stock is `0`.
- [ ] An issue of 0.001 `kg`, or one piece, more than the stock returns `409 INSUFFICIENT_STOCK`. The stock and the history do not change. The same holds for a product without movements.
- [ ] Two issues sent at once that together exceed the stock, but separately do not, give one `201` and one `409`, and the stock is not negative.
- [ ] An issue that takes the stock below the minimum stock changes `needsReorder` to `true`.
- [ ] `quantity` and `note` follow the same rules as for a receipt: invalid values return `400 VALIDATION_ERROR` and nothing is recorded, and a missing or blank `note` is returned as `null`.
- [ ] An unknown or malformed product id returns `404 NOT_FOUND`.
- [ ] The endpoint returns `401 UNAUTHENTICATED` without a session.
- [ ] The README describes the endpoint.
- [ ] `npm run check` passes, with tests for the criteria above through the HTTP API.
