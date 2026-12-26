# Keep sessions in the database instead of using JWTs

Logout, deactivation and password changes must cut off access immediately, so each session is a database row and the cookie holds only a random token. A self-contained JWT would stay valid until it expires unless we also kept a revocation list. The cost is a database lookup on every authenticated request, which is negligible with a local SQLite file.
