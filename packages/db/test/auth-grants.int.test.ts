import { fileURLToPath } from "node:url";
import { getTableName } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { authSchema } from "../src/schema";

process.loadEnvFile(fileURLToPath(new URL("../../../.env", import.meta.url)));

// The worker only dispatches the outbox; Better Auth tables (credentials, sessions, tokens) are web-only.
// Derived from the adapter schema, so a new Better Auth table that is not revoked fails here.
const AUTH_TABLES = Object.values(authSchema).map(getTableName);

describe("Better Auth table grants", () => {
  let app: pg.Pool;
  let worker: pg.Pool;
  beforeAll(() => {
    app = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_APP });
    worker = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_WORKER });
  });
  afterAll(async () => {
    await app.end();
    await worker.end();
  });

  it.each(AUTH_TABLES)("orbit_worker has no access to %s", async (t) => {
    await expect(worker.query(`select 1 from "${t}" limit 1`)).rejects.toThrow(/permission denied/);
    await expect(worker.query(`update "${t}" set id = id where false`)).rejects.toThrow(/permission denied/);
    await expect(worker.query(`delete from "${t}" where false`)).rejects.toThrow(/permission denied/);
    await expect(worker.query(`insert into "${t}" select * from "${t}" where false`)).rejects.toThrow(/permission denied/);
  });

  it("orbit_app keeps full DML on rate_limit (Better Auth prunes expired rows)", async () => {
    const r = await app.query<{ s: boolean; i: boolean; u: boolean; d: boolean }>(
      `select has_table_privilege('rate_limit', 'SELECT') s, has_table_privilege('rate_limit', 'INSERT') i,
              has_table_privilege('rate_limit', 'UPDATE') u, has_table_privilege('rate_limit', 'DELETE') d`,
    );
    expect(r.rows[0]).toEqual({ s: true, i: true, u: true, d: true });
  });
});
