import { fileURLToPath } from "node:url";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

process.loadEnvFile(fileURLToPath(new URL("../../../.env", import.meta.url)));

// FK cascades bypass RLS, so a DELETE on tenants would wipe a tenant's data (audit_log included).
describe("tenants delete grants", () => {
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

  it("orbit_app cannot delete tenants", async () => {
    await expect(app.query("delete from tenants where false")).rejects.toThrow(/permission denied/);
  });

  it("orbit_worker cannot delete tenants", async () => {
    await expect(worker.query("delete from tenants where false")).rejects.toThrow(/permission denied/);
  });
});
