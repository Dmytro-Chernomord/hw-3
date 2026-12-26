# 05: Deactivate an employee

Status: ready-for-agent
Blocked by: 03 (Add and list employees)
Spec: `../spec.md`

## What to build

An admin deactivates an employee who left. The employee loses access immediately and can no longer log in, but stays in the list and keeps the username.

## Acceptance criteria

- [ ] `POST /employees/:id/deactivate` by an admin returns 204. A repeated call also returns 204.
- [ ] After deactivation, `GET /auth/me` returns 401 for every session of that employee. Sessions of other employees keep working.
- [ ] Login of a deactivated employee with the correct password returns 401 with the same body as a wrong password.
- [ ] `GET /employees` still shows the employee, with `"active": false`.
- [ ] `POST /employees` with the username of a deactivated employee returns 409 `USERNAME_TAKEN`.
- [ ] An admin who deactivates themselves gets 409 `CANNOT_DEACTIVATE_SELF`, and their session keeps working.
- [ ] An admin can deactivate another admin.
- [ ] An unknown id and an id that is not a number return 404 `NOT_FOUND`.
- [ ] The endpoint returns 403 `FORBIDDEN` for a storekeeper and 401 `UNAUTHENTICATED` without a session.

## Also required (not visible through an API request)

- [ ] The deactivation and the removal of sessions are saved in one transaction.
- [ ] If ticket 06 is done first, test through the API that a password reset returns 204 for a deactivated employee and does not reactivate them.
- [ ] The README describes the endpoint and says that deactivation cannot be undone through the API.
- [ ] `npm run check` passes.
