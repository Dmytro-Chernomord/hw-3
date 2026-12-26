# 06: Reset an employee's password

Status: ready-for-agent
Blocked by: 03 (Add and list employees)
Spec: `../spec.md`

## What to build

An admin sets a new password for an employee who forgot theirs. All sessions of that employee end, and they log in with the new password.

## Acceptance criteria

- [ ] `PUT /employees/:id/password` by an admin with a valid `password` returns 204.
- [ ] After the reset, the employee's login returns 200 with the new password and 401 with the old one.
- [ ] After the reset, `GET /auth/me` returns 401 for every earlier session of that employee. Sessions of other employees keep working.
- [ ] An admin who resets their own password gets 409 `CANNOT_RESET_OWN_PASSWORD`. Their password and session keep working.
- [ ] A password shorter than 12 characters, a missing field or malformed JSON returns 400 `VALIDATION_ERROR`, and the old password keeps working.
- [ ] An unknown id and an id that is not a number return 404 `NOT_FOUND`.
- [ ] The endpoint returns 403 `FORBIDDEN` for a storekeeper and 401 `UNAUTHENTICATED` without a session.

## Also required (not visible through an API request)

- [ ] The new password and the removal of sessions are saved in one transaction.
- [ ] Resetting the password of a deactivated employee returns 204 and does not reactivate them. If ticket 05 is done first, test this through the API.
- [ ] The README describes the endpoint.
- [ ] `npm run check` passes.
