import { fileURLToPath } from "node:url";
import pg from "pg";
import { appDb, type Db } from "@orbit/db";
import { defaultRoleGrants, type RequestContext } from "@orbit/core";
import { setAppDb } from "@orbit/core/testing";

process.loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));

export type Env = { owner: pg.Pool; db: Db };

/** Owner pool + app DB registered as the kernel's connection. Pair with `stopEnv`. */
export async function startEnv(users: string[]): Promise<Env> {
  const owner = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_OWNER });
  const db = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(db);
  for (const u of users) await owner.query(`insert into "user" (id, name, email) values ($1, 'U', $2) on conflict do nothing`, [u, `${u}@x.com`]);
  return { owner, db };
}

export async function stopEnv(env: Env): Promise<void> {
  setAppDb(undefined);
  await env.db.$client.end();
  await env.owner.end();
}

export const mk = (userId: string, tenantId: string, role: "owner" | "member" | "viewer", teamUserIds: string[] = []): RequestContext => ({
  userId,
  tenantId,
  grants: defaultRoleGrants(role),
  teamUserIds,
  via: "ui",
});

/** Runs `fn` as orbit_owner in one transaction with app.tenant_id set (FORCE RLS applies to the owner too). */
export async function asTenant<T>(owner: pg.Pool, tenantId: string, fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await owner.connect();
  try {
    await c.query("begin");
    await c.query("select set_config('app.tenant_id', $1, true)", [tenantId]);
    const out = await fn(c);
    await c.query("commit");
    return out;
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
}

export async function addMember(owner: pg.Pool, tenantId: string, userId: string): Promise<void> {
  await asTenant(owner, tenantId, (c) => c.query("insert into memberships (id, tenant_id, user_id) values (gen_random_uuid(), $1, $2)", [tenantId, userId]));
}
