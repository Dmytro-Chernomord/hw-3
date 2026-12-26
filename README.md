# Inventory API

Inventory API for a small shop. Employees log in to use it. It keeps a list of products, records receipts, issues and corrections, and computes the stock from them.

Stack: TypeScript, Express, Drizzle and SQLite.

## Requirements

Node.js 26 or later. Node runs the TypeScript files directly, so there is no build step.

## Getting started

```sh
npm install
cp .env.example .env
```

Set `ADMIN_USERNAME` and `ADMIN_PASSWORD` in `.env`. Then start the server and log in:

```sh
npm start
curl -i -c cookies.txt -H 'Content-Type: application/json' \
  -d '{"username":"<username>","password":"<password>"}' \
  http://localhost:3000/auth/login
curl -i -b cookies.txt http://localhost:3000/auth/me
```

On start, the server creates the database file if needed and applies pending migrations. If there are no employees, it also creates the first admin.

## Configuration

The server reads these variables from `.env` or the environment.

| Variable         | Default               | Meaning                                                                                     |
| ---------------- | --------------------- | ------------------------------------------------------------------------------------------- |
| `PORT`           | `3000`                | HTTP port                                                                                   |
| `DATABASE_PATH`  | `./data/inventory.db` | Path to the SQLite database                                                                 |
| `ADMIN_USERNAME` | none                  | Username of the first admin: 3 to 32 Latin letters, digits, `.`, `_` or `-`                 |
| `ADMIN_PASSWORD` | none                  | Password of the first admin: at least 12 characters                                         |
| `NODE_ENV`       | none                  | Set to `production` in production, so that browsers send the session cookie only over HTTPS |

The server needs `ADMIN_USERNAME` and `ADMIN_PASSWORD` only while there are no employees, and does not start without them then. Later it ignores them, so remove `ADMIN_PASSWORD` after the first start.

## Commands

| Command               | Purpose                                                  |
| --------------------- | -------------------------------------------------------- |
| `npm run dev`         | Start the server and restart it on changes               |
| `npm start`           | Start the server                                         |
| `npm test`            | Run the tests                                            |
| `npm run typecheck`   | Check types                                              |
| `npm run lint`        | Check lint rules and formatting                          |
| `npm run format`      | Fix formatting and safe lint problems                    |
| `npm run check`       | Run the type check, the linter and the tests             |
| `npm run db:generate` | Generate a migration after a change in `src/db/schema.ts` |

## API

- `GET /health` returns `200 {"status":"ok"}`, or `503 {"status":"error"}` if the database is unavailable.
- `POST /auth/login` takes `{"username":"...","password":"..."}`, sets the `session` cookie and returns `200 {"employee":{"id":1,"username":"olena","role":"admin","active":true}}`. A failed login returns `401 INVALID_CREDENTIALS`. If the request has a session cookie, a successful login ends that session.
- `POST /auth/logout` ends the current session, clears the cookie and returns `204`. Other sessions of the employee keep working.
- `GET /auth/me` returns the logged-in employee in the same form.
- `PUT /auth/password` takes `{"currentPassword":"...","newPassword":"..."}`, changes the password of the logged-in employee and returns `204`. The new password needs at least 12 characters. The current session keeps working and the employee's other sessions end. A wrong current password returns `400 INVALID_CURRENT_PASSWORD`.
- `GET /employees` (admin only) returns `200 {"employees":[...]}` with all employees in the same form, ordered by id.
- `POST /employees` (admin only) takes `{"username":"...","password":"...","role":"storekeeper"}` and returns `201` with the new employee in the same form as login. The username and password follow the same rules as `ADMIN_USERNAME` and `ADMIN_PASSWORD`. The username is stored in lowercase. If the username is taken, in any letter case, the response is `409 USERNAME_TAKEN`.
- `POST /employees/:id/deactivate` (admin only) deactivates the employee, ends all their sessions and returns `204`, also when repeated. The employee can no longer log in, but stays in the list with `"active":false` and keeps the username. Deactivation cannot be undone through the API. An unknown id returns `404 NOT_FOUND`. Admins cannot deactivate themselves: the response is `409 CANNOT_DEACTIVATE_SELF`.
- `PUT /employees/:id/password` (admin only) takes `{"password":"..."}`, sets a new password for the employee, ends all their sessions and returns `204`. The password needs at least 12 characters. A deactivated employee stays deactivated. An unknown id returns `404 NOT_FOUND`. Admins cannot reset their own password: the response is `409 CANNOT_RESET_OWN_PASSWORD`. They change it with `PUT /auth/password`.
- `GET /products` returns `200 {"products":[...]}` with all products, ordered by id. A product has the form `{"id":1,"sku":"AB-1","name":"Flour","unit":"kg","stock":0,"minimumStock":2.5,"needsReorder":true}`. `stock` is the product's receipts minus its issues, plus its signed corrections. `minimumStock` is `null` if there is none. `needsReorder` is `true` if the stock is below the minimum stock.
- `GET /products/:id` returns `200 {"product":{...}}` in the same form. An unknown id returns `404 NOT_FOUND`.
- `POST /products` (admin only) takes `{"sku":"ab-1","name":"Flour","unit":"kg","minimumStock":2.5}` and returns `201 {"product":{...}}` in the same form. If the SKU is taken, in any letter case, the response is `409 SKU_TAKEN`. The fields follow these rules:
  - `sku`: 1 to 64 Latin letters, digits, `.`, `_`, `-` or `/`. It is stored in uppercase.
  - `name`: 1 to 200 characters after trimming. Several products can have the same name.
  - `unit`: `pcs`, `kg`, `l` or `m`.
  - `minimumStock`: optional, can be `null`. Otherwise greater than 0 and at most 1,000,000: a whole number for `pcs`, up to three decimal places for the other units.
- `PATCH /products/:id` (admin only) takes at least one of the fields `sku`, `name`, `unit` and `minimumStock`, for example `{"name":"Rye flour"}`. It changes only the fields that are sent and returns `200 {"product":{...}}` in the same form. The fields follow the same rules as for `POST /products`, and `"minimumStock":null` removes the minimum stock. If the minimum stock does not fit a new unit, the response is `400 VALIDATION_ERROR`; send both fields to change them together. If another product has the SKU, in any letter case, the response is `409 SKU_TAKEN`. The unit of a product with movements cannot change: the response is `409 UNIT_LOCKED`, unless the current unit is sent. An unknown id returns `404 NOT_FOUND`. A rejected request changes nothing.
- `DELETE /products/:id` (admin only) deletes a product that has no movements and returns `204`. Its SKU can then be used for a new product, which gets a new id. A product with movements cannot be deleted, so that no history is lost: the response is `409 PRODUCT_HAS_MOVEMENTS`. An unknown id returns `404 NOT_FOUND`.
- `POST /products/:id/receipts` takes `{"quantity":2.5,"note":"Invoice 17"}`, adds the quantity to the stock and returns `201 {"movement":{...},"stock":2.5}` with the stock after the receipt. A movement has the form `{"id":1,"type":"receipt","quantity":2.5,"note":"Invoice 17","recordedBy":{"id":1,"username":"olena"},"recordedAt":"2026-12-26T10:00:00.000Z"}`. The employee comes from the session and the time from the server's clock. An unknown product id returns `404 NOT_FOUND`. The fields follow these rules:
  - `quantity`: greater than 0 and at most 1,000,000: a whole number for `pcs`, up to three decimal places for the other units.
  - `note`: optional, can be `null`. At most 500 characters after trimming. An empty note becomes `null`.
- `POST /products/:id/issues` takes `{"quantity":2.5,"note":"Sold"}`, takes the quantity out of the stock and returns `201 {"movement":{...},"stock":7.5}` with the stock after the issue. The movement has the same form, with the type `issue` and the positive quantity that was sent. The fields follow the same rules as for a receipt. An issue larger than the stock returns `409 INSUFFICIENT_STOCK` and is not recorded. An unknown product id returns `404 NOT_FOUND`.
- `POST /products/:id/corrections` (admin only) takes `{"quantity":-2.5,"note":"Receipt entered twice"}`, adds the signed quantity to the stock to make up for an earlier error, and returns `201 {"movement":{...},"stock":7.5}` with the stock after the correction. The movement has the same form, with the type `correction` and the signed quantity. The earlier movements stay as they are. A correction that would make the stock negative returns `409 INSUFFICIENT_STOCK` and is not recorded. An unknown product id returns `404 NOT_FOUND`. The fields follow these rules:
  - `quantity`: from -1,000,000 to 1,000,000, but not 0: a whole number for `pcs`, up to three decimal places for the other units.
  - `note`: required, 1 to 500 characters after trimming.
- `GET /products/:id/movements` returns `200 {"movements":[...],"nextBefore":7}` with the movements of the product in the same form, newest first. An unknown product id returns `404 NOT_FOUND`. Movements cannot be edited or deleted. The query parameters are optional:
  - `limit`: the largest number of movements to return, from 1 to 200. The default is 50.
  - `before`: a movement id. Only movements with a smaller id are returned. For the next page, send the value of `nextBefore`; it is `null` on the last page.
- All routes except `GET /health` and `POST /auth/login`, including unknown ones, need the session cookie and return `401 UNAUTHENTICATED` without it. A session ends seven days after login.
- Invalid input returns `400 VALIDATION_ERROR`.
- Errors use one format: `{"error":{"code":"NOT_FOUND","message":"Route not found"}}`.

Each employee has one role:

- `admin` manages employees and products, records corrections and can do everything a storekeeper can.
- `storekeeper` works with the inventory. Admin-only endpoints return `403 FORBIDDEN` for this role.

## Structure

- `src/app.ts`: `createApp(db, options)` builds the Express app
- `src/server.ts`: starts and stops the server
- `src/config.ts`: reads environment variables
- `src/errors.ts`: JSON error responses
- `src/request-body.ts`: JSON body parsing and validation errors
- `src/auth/`: passwords, sessions, login and the session and role checks
- `src/employees/`: employee management, employee rules and the first admin
- `src/products/`: products, movements and their rules
- `src/db/`: database connection and schema
- `src/health/`: health check; each feature gets its own folder
- `drizzle/`: generated migrations, committed to git
- `tests/`: tests that call the HTTP API through `createApp`, and `createFirstAdmin` directly, with a temporary database
