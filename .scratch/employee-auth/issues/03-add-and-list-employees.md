# 03: Add and list employees

Status: ready-for-agent
Blocked by: 01 (Log in as the first admin)
Spec: `../spec.md`

## What to build

An admin adds employees with a username, an initial password and a role, and sees the list of all employees. The new employee can log in at once. Storekeepers cannot manage employees.

## Acceptance criteria

- [ ] `POST /employees` by an admin returns 201 and `{"employee": {"id", "username", "role", "active": true}}`, without a password hash.
- [ ] The new employee can log in, and `GET /auth/me` shows their role.
- [ ] An added employee with the role `admin` can add another employee.
- [ ] A username with capital letters is returned in lowercase.
- [ ] A username that exists, also in another letter case, returns 409 `USERNAME_TAKEN`.
- [ ] These return 400 `VALIDATION_ERROR`: a username shorter than 3 or longer than 32 characters, a username with characters other than Latin letters, digits, `.`, `_` and `-`, a password shorter than 12 characters, an unknown role, a missing field, malformed JSON.
- [ ] `GET /employees` by an admin returns 200 and `{"employees": [...]}` ordered by id, without password hashes.
- [ ] Both endpoints return 403 `FORBIDDEN` for a storekeeper and 401 `UNAUTHENTICATED` without a session.

## Also required (not visible through an API request)

- [ ] The README describes the endpoints and the roles.
- [ ] `npm run check` passes.
