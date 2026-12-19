-- Every future migration that adds a Better Auth table must also REVOKE ALL ON it FROM orbit_worker:
-- default privileges grant the worker DML on new tables otherwise (test/auth-grants.int.test.ts checks authSchema).
-- The worker only dispatches the outbox; it never reads or writes credentials, sessions, tokens or rate-limit counters.
REVOKE ALL ON "user", "account", "session", "verification", "rate_limit" FROM orbit_worker;
