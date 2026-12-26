# 06: Delete a product

Status: ready-for-agent

**Blocked by:** 02 (Record receipts and view history)

**Spec:** `../spec.md` (stock, product endpoints, errors)

**What to build:** An admin deletes a product that was added by mistake. This works only while the product has no movements, so that no history is ever lost.

## Acceptance criteria

- [ ] `DELETE /products/:id` as an admin returns `204` for a product without movements. `GET /products/:id` then returns `404 NOT_FOUND`, and `GET /products` lists the other products only.
- [ ] A second deletion of the same product returns `404 NOT_FOUND`.
- [ ] A product with movements returns `409 PRODUCT_HAS_MOVEMENTS`. The product, its stock and its history do not change.
- [ ] The SKU of a deleted product can be used for a new product, which gets a new id.
- [ ] The endpoint returns `403 FORBIDDEN` for a storekeeper, and the product stays.
- [ ] An unknown or malformed id returns `404 NOT_FOUND`.
- [ ] The endpoint returns `401 UNAUTHENTICATED` without a session.
- [ ] The README describes the endpoint.
- [ ] `npm run check` passes, with tests for the criteria above through the HTTP API.
