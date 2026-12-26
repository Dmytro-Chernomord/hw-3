# 01: Add and view products

Status: ready-for-agent

**Blocked by:** None (can start immediately)

**Spec:** `../spec.md` (field rules, product endpoints, errors)

**What to build:** An admin adds a product with a SKU, a name, a unit and an optional minimum stock. Every logged-in employee can list all products or view one, with its stock and the reorder mark. There are no movements yet, so every stock is 0.

## Acceptance criteria

- [ ] `POST /products` as an admin with `{"sku":"ab-1","name":" Flour ","unit":"kg","minimumStock":2.5}` returns `201 {"product":{...}}` with an `id`, `sku` `"AB-1"`, `name` `"Flour"`, `unit` `"kg"`, `stock` `0`, `minimumStock` `2.5` and `needsReorder` `true`.
- [ ] Without `minimumStock`, or with `null`, the product has `minimumStock` `null` and `needsReorder` `false`.
- [ ] `GET /products` returns `200 {"products":[...]}` with all products ordered by id, for a storekeeper and for an admin. It returns an empty list if there are none.
- [ ] `GET /products/:id` returns `200 {"product":{...}}` in the same form, for both roles. An unknown or malformed id returns `404 NOT_FOUND`.
- [ ] A SKU that is taken, also in another letter case, returns `409 SKU_TAKEN`, and the list does not change. Two products can have the same name.
- [ ] `400 VALIDATION_ERROR` is returned for:
  - a missing `sku`, or one that is empty, longer than 64 characters or has a character other than Latin letters, digits, `.`, `_`, `-` and `/`
  - a missing `name`, or one that is empty after trimming or longer than 200 characters
  - a `unit` other than `pcs`, `kg`, `l` and `m`
  - a `minimumStock` that is not a number or `null`, is 0 or negative, or is above 1,000,000
  - a `minimumStock` that is fractional for `pcs`, or has more than three decimal places for `kg`, `l` or `m`
- [ ] The longest allowed SKU and name, and a `minimumStock` of 1,000,000 and of 0.001 `kg`, are accepted.
- [ ] `POST /products` as a storekeeper returns `403 FORBIDDEN`.
- [ ] All three endpoints return `401 UNAUTHENTICATED` without a session.
- [ ] The README describes the three endpoints and no longer says that there is no inventory logic.
- [ ] `npm run check` passes, with tests for the criteria above through the HTTP API.
