# 04: Change own password

Status: ready-for-agent
Blocked by: 01 (Log in as the first admin)
Spec: `../spec.md`

## What to build

An employee changes their own password after confirming the current one. Their other sessions end, and the current one keeps working.

## Acceptance criteria

- [ ] `PUT /auth/password` with the correct `currentPassword` and a valid `newPassword` returns 204.
- [ ] After the change, login with the new password returns 200 and with the old one 401.
- [ ] After the change, `GET /auth/me` returns 200 in the current session and 401 in the employee's other sessions.
- [ ] A wrong `currentPassword` returns 400 `INVALID_CURRENT_PASSWORD`. The old password and all sessions keep working.
- [ ] A `newPassword` shorter than 12 characters, a missing field or malformed JSON returns 400 `VALIDATION_ERROR`, and the old password keeps working.
- [ ] Without a session, the endpoint returns 401 `UNAUTHENTICATED`.

## Also required (not visible through an API request)

- [ ] The new password and the removal of the other sessions are saved in one transaction.
- [ ] After hashing, the change is saved only if the employee is still active and the password hash is unchanged.
- [ ] The README describes the endpoint.
- [ ] `npm run check` passes.
