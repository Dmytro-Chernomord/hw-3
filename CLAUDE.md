## Agent skills

### Issue tracker

Issues and specs live as local markdown files under `.scratch/<feature-slug>/`. See `docs/agents/issue-tracker.md`.

Do not read the specs and tickets of completed features in `.scratch/` unless the user explicitly asks for it. A feature is completed when all its tickets have `Status: done`; the status in `spec.md` does not count. Check this without opening the files: `grep -r '^Status:' .scratch/*/issues/`.

### Triage labels

The five default triage roles, each label equal to its role name. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Ticket workflow

After `implement`, the ticket waits for the user's review. Mark it done only when the user says the review has passed. Then, in this order:

1. Commit all uncommitted changes that belong to the ticket.
2. Set `Status: done` in the ticket's markdown file and commit that change separately.
3. Push the commits.

Write commit messages in English, in Conventional Commits format, with the ticket number and name as the scope, for example `feat(01-register): add registration form`.
