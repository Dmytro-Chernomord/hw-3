# Employee authentication

Status: ready-for-agent

## Problem Statement

The Inventory API has no notion of who is calling it. Any future endpoint would be open to everyone who can reach the server. The shop needs only its own employees to use the API, and only admins to decide who is an employee. When someone leaves, their access must end immediately.

## Solution

Employees log in with a username and password and get a session that lasts seven days. Every endpoint requires a session, except the health check and login. New endpoints are protected without extra work.

There is no open registration. Admins add employees, list them, deactivate them and reset their passwords. Employees change their own password. The first admin is created at server start from environment variables if the database has no employees.

Vocabulary follows `GLOSSARY.md`. The choice of database sessions is recorded in ADR-0001.

## User Stories

### Login and sessions

1. As an employee, I want to log in with my username and password, so that I can use the API.
2. As an employee, I want my username to work in any letter case, so that a capital letter does not lock me out.
3. As an employee, I want to stay logged in for seven days, so that I do not log in every shift.
4. As an employee, I want the session to end exactly seven days after login, even if I use it daily, so that a forgotten session does not live forever.
5. As an employee, I want to be logged in on several clients at once, so that I can use both a phone and a computer.
6. As an employee, I want logout to end only my current session, so that my other clients stay logged in.
7. As an employee, I want the token to stop working right after logout, so that nobody can reuse it on a shared computer.
8. As an employee, I want a new login in the same browser to replace the old session, so that no unused session stays behind.
9. As a browser client, I want to ask who is logged in, so that I can show the right screen without reading the cookie.
10. As a browser client, I want a clear error when the session is missing or expired, so that I can show the login form.

### Passwords

11. As an employee, I want to change my own password, so that the admin who added me no longer knows it.
12. As an employee, I want to confirm my current password when I change it, so that someone at my unlocked computer cannot take over my access.
13. As an employee, I want a password change to end my other sessions but keep the current one, so that I cut off anyone else without logging in again.
14. As an employee who forgot the password, I want an admin to set a new one, so that I can work again with the same username.
15. As an admin, I want a password reset to end all sessions of that employee, so that the old access stops working.

### Employee management

16. As an admin, I want to add an employee with a username, an initial password and a role, so that they can start working.
17. As an admin, I want to add another admin, so that the shop does not depend on one person.
18. As an admin, I want an error when a username is taken, including by a deactivated employee, so that one username always means one person.
19. As an admin, I want to list all employees, including deactivated ones, so that I can see who has access.
20. As an admin, I want to deactivate an employee, so that a person who left can no longer log in.
21. As an admin, I want deactivation to end all sessions of that employee at once, so that they lose access immediately.
22. As an admin, I want deactivated employees to stay on record, so that future inventory operations can still refer to them.
23. As an admin, I want repeated deactivation to succeed, so that a retry is harmless.
24. As an admin, I want to be prevented from deactivating myself, so that the shop always has an active admin.
25. As an admin, I want to do everything a storekeeper can, so that I can also work in the warehouse.
26. As a storekeeper, I want a clear error when I call an admin endpoint, so that I know I lack the permission.

### Operation and security

27. As a server operator, I want the first admin created from environment variables when there are no employees, so that I can log in to a new installation.
28. As a server operator, I want the server to stop with a clear message if those variables are missing or invalid and there are no employees, so that I do not run a server nobody can log in to.
29. As a server operator, I want those variables ignored once any employee exists, so that a restart never changes or adds employees.
30. As a server operator, I want the health check to work without a session, so that monitoring needs no credentials.
31. As a server operator, I want the cookie to require HTTPS in production but not locally, so that production is safe and I can test with curl over HTTP.
32. As a shop owner, I want nobody to be able to register on their own, so that only employees have access.
33. As a shop owner, I want failed logins to look the same whatever the reason, so that outsiders cannot discover usernames.
34. As a shop owner, I want passwords and tokens stored only as hashes, so that a leaked database file does not give access.
35. As a developer, I want new endpoints to require a session by default, so that I cannot leave one open by mistake.

## Implementation Decisions

### Modules

- **App factory**: gets two new parameters besides the database: a function that returns the current time, and whether the cookie is `Secure`.
- **Auth feature**: login, logout, current employee, own password change, and the middleware that requires a session or the admin role.
- **Employees feature**: add, list, deactivate and reset a password.
- **First admin**: a separate function that the server start calls after migrations and before listening.
- **Config**: reads `ADMIN_USERNAME`, `ADMIN_PASSWORD` and `NODE_ENV`. Missing or invalid admin variables are an error only if there are no employees, so the first admin function decides that, not the config loader.
- **Errors**: the existing JSON error format stays. Expected errors get their own status and code and are not logged as unexpected errors.
- No new dependencies. Password hashing and tokens use Node's built-in crypto.

### Protection by default

- Only `GET /health` and `POST /auth/login` are registered before the session check. Everything registered after it is protected.
- Without a valid session, an unknown route returns 401. With one, it returns 404. This changes current behavior.
- The session check runs before request bodies of protected endpoints are parsed.

### Schema

- **Employees**: integer id, unique username in lowercase, password hash, role (`admin` or `storekeeper`), creation time, and deactivation time that is empty while the employee is active.
- **Sessions**: hash of the token (unique), employee reference, and expiry time.
- The change ships as a generated migration.

### Sessions and cookie

- The token is 32 random bytes. The database holds only its SHA-256 hash. The token itself is only in the cookie.
- The cookie is named `session`, with `HttpOnly`, `SameSite=Strict`, `Path=/` and a seven-day lifetime. It is `Secure` only if `NODE_ENV=production`.
- A session is valid while the current time is before its expiry time. It is not extended by use.
- Each request reads the employee from the database, so the role and deactivation are always current.
- A successful login deletes all expired sessions of all employees, and also the session from the cookie sent with the login request, if any. A failed login deletes nothing.
- Logout deletes the current session and clears the cookie.

### Usernames and passwords

- A username has 3 to 32 characters: Latin letters, digits, `.`, `_` and `-`. It is converted to lowercase before it is stored or compared.
- A password has at least 12 characters, with no rules about character types.
- Passwords are hashed with asynchronous `scrypt` and a random salt per password. The parameters are stored with the hash.
- Login does the same hashing work for an unknown username, a wrong password and a deactivated employee, and returns the same response.
- Hashing is asynchronous, so the employee can change while it runs. Login creates the session only if the employee is still active and the password hash is unchanged. A password change makes the same check before it writes.
- Changes that touch both an employee and their sessions happen in one transaction.

### API contract

| Endpoint | Access | Success |
| --- | --- | --- |
| `POST /auth/login` | public | 200 with the employee, sets the cookie |
| `POST /auth/logout` | any employee | 204 |
| `GET /auth/me` | any employee | 200 with the current employee |
| `PUT /auth/password` | any employee | 204 |
| `GET /employees` | admin | 200 with all employees |
| `POST /employees` | admin | 201 with the new employee |
| `POST /employees/:id/deactivate` | admin | 204, also when repeated |
| `PUT /employees/:id/password` | admin | 204 |

- Request fields: `username` and `password` for login; `username`, `password` and `role` for adding an employee; `currentPassword` and `newPassword` for the own password change; `password` for a reset.
- An employee in a response has `id`, `username`, `role` and `active`. The password hash is never returned.
- Single employees are returned as `{"employee": {...}}` and the list as `{"employees": [...]}`, ordered by id.

| Status and code | When |
| --- | --- |
| 400 `VALIDATION_ERROR` | malformed JSON, or missing or invalid fields |
| 400 `INVALID_CURRENT_PASSWORD` | wrong current password in a password change |
| 401 `INVALID_CREDENTIALS` | failed login, whatever the reason |
| 401 `UNAUTHENTICATED` | no valid session |
| 403 `FORBIDDEN` | a storekeeper calls an admin endpoint |
| 404 `NOT_FOUND` | unknown route or employee, including an id that is not a number |
| 409 `USERNAME_TAKEN` | the username exists, also if deactivated |
| 409 `CANNOT_DEACTIVATE_SELF` | an admin deactivates themselves |
| 409 `CANNOT_RESET_OWN_PASSWORD` | an admin resets their own password instead of changing it |

- Login checks only that both fields are strings. A username or password that breaks the format rules is a failed login, not a validation error.
- Resetting the password of a deactivated employee is allowed and does not reactivate them.

### First admin

- "No employees" means no records at all. If only deactivated employees exist, no admin is created.
- The variables follow the same username and password rules as any employee.
- The error message names the variable and the rule but never prints the password.

### Documentation

- The README describes the new variables, endpoints and `NODE_ENV=production`. It no longer says that defaults work without setup.
- The README advises removing `ADMIN_PASSWORD` from the environment after the first start.
- The user adds `ADMIN_USERNAME` and `ADMIN_PASSWORD` to `.env.example` themselves.

## Testing Decisions

A good test checks what a caller can observe: status, body, cookie, and whether later requests work. Tests do not call internal functions, check which functions were called, or read tables to confirm behavior that the API shows.

Two seams, agreed with the user:

1. **HTTP API through the app factory**, with a temporary database. This is the existing seam and covers almost everything. The test controls the current time through the time function, so session expiry is tested without waiting or fake timers.
2. **The first admin function**, called with a database and settings. The result is checked by logging in through the HTTP API where possible.

Tests get their first employee through the first admin function and add others through the API.

Points that need particular attention:

- Every protected endpoint and an unknown route return 401 without a session; the health check and login do not.
- A session works just before seven days and fails at exactly seven days, also when it was used in between.
- A token fails right after logout, deactivation, a password reset, and a password change from another session.
- Unknown username, wrong password and deactivated employee give identical login responses.
- The cookie has the right attributes in both modes.
- The first admin function creates an admin in an empty database, fails on missing or invalid variables, and does nothing if an employee exists.

Hashed storage cannot be seen through the API. One narrow check that the database contains neither the password nor the token in plain text is acceptable.

Prior art: the existing health check and 404 tests, which call the app factory with a temporary database through supertest. The 404 test must change, because an unknown route now needs a session. This is a requested behavior change, not a workaround.

## Out of Scope

- Open registration.
- Password reset by email.
- Reactivating an employee, and changing a role or username.
- Limiting login attempts. The API is not open to the internet; this must be reconsidered if that changes.
- Extending a session by use, and listing one's own sessions.
- CORS, because the browser client is on the same site.
- Inventory endpoints and storekeeper-specific permissions.
- A background job that deletes expired sessions.

## Further Notes

- An accidental deactivation cannot be undone through the API. The person needs a new username.
- If the only admin forgets the password, the API cannot help. Someone must change the database directly.
- If `NODE_ENV=production` is not set in production, the cookie is sent without `Secure`. The server does not detect this.
