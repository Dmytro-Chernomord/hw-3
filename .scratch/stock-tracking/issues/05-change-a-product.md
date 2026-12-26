# 05: Change a product

Status: ready-for-agent

**Blocked by:** 02 (Record receipts and view history)

**Spec:** `../spec.md` (field rules, product endpoints, errors)

**What to build:** An admin changes the SKU, name, minimum stock or unit of a product by sending only the fields to change. The unit is locked once the product has movements, so that the history keeps its meaning.

## Acceptance criteria

- [ ] `PATCH /products/:id` as an admin with only `{"name":"Rye flour"}` returns `200 {"product":{...}}` with the new name and all other fields unchanged. `GET /products/:id` shows the same.
- [ ] `sku`, `name` and `minimumStock` can be changed for a product with movements. Its stock and history do not change.
- [ ] A new SKU is returned in uppercase. A SKU of another product, also in another letter case, returns `409 SKU_TAKEN`. Sending the product's own SKU, in any letter case, succeeds.
- [ ] A new `minimumStock` changes `needsReorder` accordingly. `null` removes the minimum, and `needsReorder` is then `false`.
- [ ] The unit of a product without movements can be changed.
- [ ] A different unit for a product with movements returns `409 UNIT_LOCKED`. Sending the current unit succeeds.
- [ ] With `unit` `"kg"`, `minimumStock` `2.5` and no movements, `{"unit":"pcs"}` returns `400 VALIDATION_ERROR`. `{"unit":"pcs","minimumStock":3}` and `{"unit":"pcs","minimumStock":null}` succeed.
- [ ] A body with none of the four fields returns `400 VALIDATION_ERROR`. So does any field value that is invalid when a product is added, and `null` for `sku`, `name` or `unit`.
- [ ] After any rejected request, `GET /products/:id` shows the product unchanged, also when other fields in the request were valid.
- [ ] The endpoint returns `403 FORBIDDEN` for a storekeeper.
- [ ] An unknown or malformed id returns `404 NOT_FOUND`.
- [ ] The endpoint returns `401 UNAUTHENTICATED` without a session.
- [ ] The README describes the endpoint.
- [ ] `npm run check` passes, with tests for the criteria above through the HTTP API.
