-- The worker only dispatches the outbox; it never reads or writes credentials, sessions, tokens or rate-limit counters.
REVOKE ALL ON "user", "account", "session", "verification", "rate_limit" FROM orbit_worker;
