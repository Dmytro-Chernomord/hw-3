# 01: Log in as the first admin

Status: ready-for-agent
Blocked by: None (can start immediately)
Spec: `../spec.md`

## What to build

On a new installation, the server creates the first admin from `ADMIN_USERNAME` and `ADMIN_PASSWORD`. The admin logs in, gets a session cookie and can ask who is logged in. Everything except the health check and login requires a session, including routes added later.

## Acceptance criteria

First admin (start the server with an empty database):

- [ ] With valid variables, `POST /auth/login` with those credentials returns 200 and `{"employee": {"id", "username", "role": "admin", "active": true}}`, without a password hash.
- [ ] After a restart with a different `ADMIN_USERNAME` and `ADMIN_PASSWORD`, login with the original credentials returns 200 and with the new ones 401.
- [ ] After a restart without the variables, login with the original credentials still returns 200.

Login:

- [ ] Login works with the username in any letter case. The response shows it in lowercase.
- [ ] An unknown username and a wrong password both return 401 with an identical body and the code `INVALID_CREDENTIALS`, and set no cookie.
- [ ] A username or password that breaks the format rules also returns 401 `INVALID_CREDENTIALS`.
- [ ] Malformed JSON, or a missing or non-string field, returns 400 `VALIDATION_ERROR`.
- [ ] `Set-Cookie` contains `session`, `HttpOnly`, `SameSite=Strict`, `Path=/` and a seven-day lifetime. It contains `Secure` only in production mode.

Session check:

- [ ] `GET /auth/me` returns 200 with the current employee when called with the cookie.
- [ ] `GET /auth/me` returns 401 `UNAUTHENTICATED` without a cookie and with an invalid token.
- [ ] `GET /auth/me` returns 200 just before seven days after login and 401 at exactly seven days, even if the session was used in between.
- [ ] Two logins from different clients give two sessions that both work.
- [ ] `GET /health` returns 200 without a session.
- [ ] An unknown route returns 401 without a session and 404 `NOT_FOUND` with one.

## Also required (not visible through an API request)

- [ ] With no employees and a missing or invalid variable, the server does not start. The message names the variable and the rule and never prints the password. Tested through the first admin function.
- [ ] "No employees" means no records at all, so deactivated employees count.
- [ ] The database contains neither the password nor the token in plain text.
- [ ] An unknown username costs the same hashing work as a wrong password. The same rule covers deactivated employees.
- [ ] After hashing, login creates the session only if the employee is still active and the password hash is unchanged.
- [ ] The employee table already has the deactivation time from the spec, so that `active` is part of the API from the start.
- [ ] The existing 404 test is updated to the new behavior.
- [ ] The README describes the variables, the endpoints, `NODE_ENV=production` and removing `ADMIN_PASSWORD` after the first start. It no longer says that defaults work without setup.
- [ ] `npm run check` passes.

The user adds the two variables to `.env.example` themselves. Remind them in the final report.
