# Stock tracking

Status: ready-for-agent

## Problem Statement

The shop's employees can log in to the API, but the API knows nothing about the goods in the warehouse. Nobody can look up how much of a product is left, see what came in or went out, or tell who recorded it. Nobody is warned when a product runs low.

## Solution

The API keeps a list of products and a permanent history of movements for each of them. Goods enter the warehouse through a receipt and leave it through an issue. An error is made up for with a correction, never by editing history. A product's stock is always the sum of its movements, and **stock can never be negative**: an issue or a correction that would make it negative is rejected. A product can have a minimum stock, and is marked for reordering while its stock is lower.

A storekeeper views products, stock and history, and records receipts and issues. An admin can do all of that, and also manages products and records corrections.

## User Stories

Viewing products and stock:

1. As a storekeeper, I want to list all products with their current stock, so that I know what is in the warehouse.
2. As a storekeeper, I want to see the unit of each product, so that I read its quantities correctly.
3. As a storekeeper, I want to view one product by its id, so that I can check its stock without loading the whole list.
4. As a storekeeper, I want products without movements to show a stock of 0, so that new products are in the list too.
5. As a storekeeper, I want products whose stock is below the minimum stock to be marked, so that I know what needs reordering.
6. As a storekeeper, I want a product whose stock equals its minimum stock not to be marked, so that the mark means there is really too little.
7. As a storekeeper, I want products without a minimum stock never to be marked, so that products we do not reorder cause no noise.
8. As an admin, I want to view products, stock and history like a storekeeper, so that I need only one account.

Managing products:

9. As an admin, I want to add a product with a name, SKU and unit, so that its stock can be tracked.
10. As an admin, I want to set an optional minimum stock when I add a product, so that it is marked in time.
11. As an admin, I want a new product to start with a stock of 0, so that all stock comes from recorded movements.
12. As an admin, I want a SKU to be unique regardless of letter case, so that `ab-1` and `AB-1` cannot be two products.
13. As an admin, I want a clear error if a SKU is taken, so that I can choose another.
14. As an admin, I want two products to be allowed the same name, so that only the SKU has to tell them apart.
15. As an admin, I want to change the name and SKU of a product at any time, so that I can fix mistakes and follow relabelling.
16. As an admin, I want to change or remove the minimum stock at any time, so that the mark follows how the product sells.
17. As an admin, I want to change only the fields I send, so that I do not have to repeat the others.
18. As an admin, I want to change the unit of a product that has no movements, so that I can fix a mistake made when adding it.
19. As an admin, I want the unit to be locked once the product has movements, so that the history keeps its meaning.
20. As an admin, I want a unit change to be rejected if the minimum stock does not fit the precision of the new unit, so that a product counted in pieces never has a fractional minimum.
21. As an admin, I want to change the unit and the minimum stock in one request, so that I can move to a unit with another precision.
22. As an admin, I want to delete a product that has no movements, so that I can remove one added by mistake.
23. As an admin, I want deletion of a product with movements to be rejected, so that no history is lost.
24. As an admin, I want to use the SKU of a deleted product again, so that I can add the product anew.

Recording movements:

25. As a storekeeper, I want to record a receipt, so that the stock grows when goods arrive.
26. As a storekeeper, I want to record an issue, so that the stock falls when goods leave for any reason.
27. As a storekeeper, I want an issue larger than the stock to be rejected, so that the stock never becomes negative.
28. As a storekeeper, I want to issue exactly all of the stock, so that the product can go down to 0.
29. As a storekeeper, I want a rejected movement to leave no trace, so that the history and the stock stay right.
30. As a storekeeper, I want to add an optional note to a receipt or an issue, so that I can mention an invoice number or a reason.
31. As a storekeeper, I want to enter up to three decimal places for kilograms, litres and metres, so that I can record exact quantities.
32. As a storekeeper, I want fractional pieces to be rejected, so that typing errors are caught.
33. As a storekeeper, I want too many decimal places to be rejected and not rounded, so that the record is what I entered.
34. As a storekeeper, I want decimal quantities to add up exactly, so that 0.1 kg and 0.2 kg make 0.3 kg.
35. As a storekeeper, I want to see the new stock right after I record a movement, so that I can compare it with the shelf.
36. As an admin, I want to record a correction that raises or lowers the stock, so that I can make up for an error.
37. As an admin, I want a correction without a note to be rejected, so that every correction is explained.
38. As an admin, I want a correction that would make the stock negative to be rejected, so that the stock is always possible.

History:

39. As a storekeeper, I want to see the movements of one product, newest first, so that I can follow how its stock came about.
40. As a storekeeper, I want each movement to show who recorded it, so that I know whom to ask.
41. As a storekeeper, I want each movement to show its type, quantity, note and time, so that I understand what happened.
42. As a storekeeper, I want to load older movements page by page, so that a long history stays fast.
43. As an admin, I want movements to keep showing an employee who was deactivated later, so that responsibility stays clear.
44. As an admin, I want nobody to be able to edit or delete a movement, not even me, so that I can trust the history.
45. As an admin, I want the server to set the time of a movement, so that nobody can backdate it.

Access:

46. As an admin, I want storekeepers to be unable to manage products or record corrections, so that these stay my responsibility.
47. As an admin, I want all of this to need a login, so that outsiders cannot see or change the stock.

## Implementation Decisions

**Modules**

- A new products feature module holds the routes and the rules for products and movements. It is mounted after the session check, like the employee routes.
- The employee routes require the admin role for their whole path. Products mix roles, so the existing admin check goes on the individual admin-only routes.
- The existing error format, JSON body parsing and validation helpers are reused and extended for numbers and optional or nullable fields.
- The README documents the new endpoints and no longer says that there is no inventory logic. No new dependencies.

**Schema**

- Products: id (never reused), SKU (unique, stored in uppercase), name, unit (`pcs`, `kg`, `l`, `m`), optional minimum stock, creation time.
- Movements: id (never reused), product, type (`receipt`, `issue`, `correction`), quantity, optional note, the employee who recorded it, time. There is an index on the product.
- Quantities and minimum stock are stored as integer thousandths of the unit, for all units.
- The database has check constraints for the allowed units and types, as it has for roles.
- Existing data is unaffected. The migration is generated with the existing tool.

**Stock**

- Stock is computed as the sum of the product's movements and is not stored (ADR-0002).
- Requirement: **stock can never be negative**. It holds for issues and for corrections. The check and the insert run in one transaction.
- The unit lock and the deletion rule are also checked in the same transaction as the write.
- No endpoint edits or deletes a movement.

**Field rules**

- `sku`: required, 1 to 64 characters: Latin letters, digits, `.`, `_`, `-`, `/`. Compared without regard to letter case and returned in uppercase.
- `name`: required, trimmed, 1 to 200 characters after trimming. It need not be unique.
- `unit`: required, one of `pcs`, `kg`, `l`, `m`.
- `minimumStock`: optional; `null` or absent on creation means none. Otherwise a number greater than 0 and at most 1,000,000, with the precision of the unit.
- `quantity`: a JSON number with the precision of the unit. For receipts and issues it is greater than 0 and at most 1,000,000. For corrections it is a signed difference, not 0, between -1,000,000 and 1,000,000.
- Precision: whole numbers for `pcs`; up to three decimal places for `kg`, `l` and `m`. Extra decimal places are rejected, not rounded.
- `note`: trimmed, at most 500 characters after trimming. Optional for receipts and issues, where an empty note becomes `null`. Required for corrections, where it must not be empty after trimming.

**Product endpoints**

A product is returned as `{"id":1,"sku":"AB-1","name":"Flour","unit":"kg","stock":2.5,"minimumStock":5,"needsReorder":true}`. `minimumStock` is `null` if there is none. `needsReorder` is true only if there is a minimum stock and the stock is strictly below it.

- `GET /products`: `200 {"products":[...]}`, all products ordered by id, without paging. This is also the view of all current stock; there is no separate stock endpoint.
- `GET /products/:id`: `200 {"product":{...}}`.
- `POST /products` (admin): `201 {"product":{...}}`. Initial stock cannot be set.
- `PATCH /products/:id` (admin): changes only the fields sent out of `sku`, `name`, `unit` and `minimumStock`, and returns `200 {"product":{...}}`. A body with none of these fields is a validation error. `minimumStock: null` removes the minimum. The precision rule applies to the resulting product, so an existing minimum stock that does not fit a new unit gives `400`.
- `DELETE /products/:id` (admin): `204`.

**Movement endpoints**

A movement is returned as `{"id":7,"type":"issue","quantity":2.5,"note":null,"recordedBy":{"id":1,"username":"olena"},"recordedAt":"2026-12-26T10:00:00.000Z"}`. The quantity of an issue is positive, as it was entered; the type gives the direction. Only a correction's quantity has a sign.

- `POST /products/:id/receipts`, `POST /products/:id/issues` and `POST /products/:id/corrections` (the last one admin only) take `{"quantity":2.5,"note":"..."}` and return `201 {"movement":{...},"stock":7.5}` with the stock after the movement.
- The employee comes from the session and the time from the server's clock. Neither can be set in the body.
- `GET /products/:id/movements`: `200 {"movements":[...],"nextBefore":7}`, newest first, ordered by descending id. `limit` is a whole number from 1 to 200, 50 by default. `before` is a movement id; only movements with a smaller id are returned. `nextBefore` is the value of `before` for the next page, or `null` on the last page. A malformed `limit` or `before` is a validation error.

**Errors**

| Response                    | When                                                                                                    |
| --------------------------- | ------------------------------------------------------------------------------------------------------- |
| `400 VALIDATION_ERROR`      | Invalid input                                                                                           |
| `401 UNAUTHENTICATED`       | No valid session                                                                                        |
| `403 FORBIDDEN`             | A storekeeper calls an admin-only endpoint                                                              |
| `404 NOT_FOUND`             | Unknown or malformed product id                                                                         |
| `409 SKU_TAKEN`             | Another product has the SKU                                                                             |
| `409 UNIT_LOCKED`           | The unit of a product with movements would change; sending the current unit is not an error              |
| `409 PRODUCT_HAS_MOVEMENTS` | Deletion of a product with movements                                                                    |
| `409 INSUFFICIENT_STOCK`    | An issue or a correction would make the stock negative; nothing is recorded                             |

## Testing Decisions

- There is one seam, and it already exists: the HTTP API through `createApp`, with a temporary migrated database and a controlled clock. No new seams. The user confirmed this.
- A good test sends requests and checks responses and later reads through the API. It does not query tables or call internal functions, so it survives refactoring.
- Prior art: the employee and auth tests, with their setup of a first admin, login helper and request helpers.
- All endpoints above are tested, with a focus on these cases:
  - Stock after a mix of receipts, issues and corrections, including `0.1 + 0.2 = 0.3`.
  - An issue and a negative correction of exactly the stock succeed. One step (0.001 or one piece) more gives `409`, and neither the stock nor the history changes.
  - Quantity limits and precision for whole and fractional units.
  - `needsReorder` below, at and above the minimum stock, and without one.
  - SKU conflicts in another letter case, on creation and on change, and reuse after deletion.
  - Unit change before and after the first movement, with a minimum stock that does and does not fit, and with both fields in one request.
  - Deletion with and without movements.
  - Paging: order, default and maximum `limit`, following `nextBefore` to the end, an exact last page, and movements of other products left out.
  - The author stays visible after deactivation, and the time comes from the controlled clock.
  - Every endpoint without a session, and every admin-only endpoint as a storekeeper.

## Out of Scope

- Archiving products. A product with movements stays in the list for good; an admin can remove its minimum stock so that it is not marked.
- Idempotency keys. A repeated request can record a movement twice; an admin makes up for it with a correction.
- Filtering products by the reorder mark, and searching or paging the product list.
- Filtering movements by date or type.
- Backdated movements.
- Storing the reason for an issue as a separate field; the note can hold it.
- Setting a counted stock directly, and linking a correction to the movement it makes up for.
- Prices, suppliers, several warehouses and unit conversion.

## Further Notes

- Terms follow `GLOSSARY.md`. "Issue" there is a movement out of the warehouse ("списання" in the original request), not a ticket.
- The cost of summing movements on each read has not been measured. It is expected to be acceptable for a small shop (ADR-0002).
