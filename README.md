# Inventory API

Inventory API for a small shop. This is the project skeleton: it has a database connection, tests and a health check, but no business logic yet.

Stack: TypeScript, Express, Drizzle and SQLite.

## Requirements

Node.js 26 or later. Node runs the TypeScript files directly, so there is no build step.

## Getting started

```sh
npm install
npm start
curl -i http://localhost:3000/health
```

On start, the server creates the database file if needed and applies pending migrations.

## Configuration

Defaults work without any setup. To change them, copy `.env.example` to `.env`.

| Variable        | Default               | Meaning                     |
| --------------- | --------------------- | --------------------------- |
| `PORT`          | `3000`                | HTTP port                   |
| `DATABASE_PATH` | `./data/inventory.db` | Path to the SQLite database |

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
- Errors use one format: `{"error":{"code":"NOT_FOUND","message":"Route not found"}}`.

## Structure

- `src/app.ts`: `createApp(db)` builds the Express app
- `src/server.ts`: starts and stops the server
- `src/config.ts`: reads environment variables
- `src/errors.ts`: JSON error responses
- `src/db/`: database connection and schema
- `src/health/`: health check; each feature gets its own folder
- `drizzle/`: generated migrations, committed to git
- `tests/`: tests that call the HTTP API through `createApp`, with a temporary database
