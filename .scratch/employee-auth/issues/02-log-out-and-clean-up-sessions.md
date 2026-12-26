# 02: Log out and clean up sessions

Status: ready-for-agent
Blocked by: 01 (Log in as the first admin)
Spec: `../spec.md`

## What to build

An employee logs out, and the token of that session stops working immediately. Sessions on other clients keep working. A successful login removes sessions that are no longer needed.

## Acceptance criteria

- [ ] `POST /auth/logout` with a valid session returns 204 and clears the cookie.
- [ ] After logout, `GET /auth/me` with the old token returns 401 `UNAUTHENTICATED`.
- [ ] With two sessions of one employee, logout from the first leaves `GET /auth/me` in the second at 200.
- [ ] `POST /auth/logout` without a valid session returns 401 `UNAUTHENTICATED`.
- [ ] A successful login sent with a valid session cookie returns a new token. The old token then returns 401 on `GET /auth/me`.
- [ ] A failed login sent with a valid session cookie leaves that session working.

## Also required (not visible through an API request)

- [ ] A successful login deletes the expired sessions of all employees from the database. A failed login deletes nothing. Expired tokens already return 401, so this needs one narrow database check.
- [ ] The README describes the endpoint.
- [ ] `npm run check` passes.
