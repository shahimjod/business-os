import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import pg from "pg";
import { appDb } from "@orbit/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant, type AppTx } from "../src";
import { setAppDb } from "../src/testing";

process.loadEnvFile(fileURLToPath(new URL("../../../.env", import.meta.url)));

const A = "0190b000-0000-7000-8000-00000000000a";
const B = "0190b000-0000-7000-8000-00000000000b";
const BIG = "0190b000-0000-7000-8000-00000000000c";
const U1 = "search-ids-1";
const U2 = "search-ids-2";
const FNS = ["search_company_ids", "search_deal_ids", "search_people_ids"] as const;
type Fn = (typeof FNS)[number];

let owner: pg.Pool;
let app: ReturnType<typeof appDb>;

async function asTenant(tenantId: string, fn: (c: pg.PoolClient) => Promise<void>): Promise<void> {
  const c = await owner.connect();
  try {
    await c.query("begin");
    await c.query("select set_config('app.tenant_id', $1, true)", [tenantId]);
    await fn(c);
    await c.query("commit");
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
}

const search = async (tx: AppTx, fn: Fn, pattern: string, owners: string[] | null = null, max = 100): Promise<string[] | null> => {
  const r = await tx.execute(sql`select public.${sql.raw(fn)}(${pattern}, ${sql.param(owners)}::text[], ${max}) as ids`);
  return (r.rows[0] as { ids: string[] | null }).ids;
};
const inTenant = (tenantId: string, ...args: [fn: Fn, pattern: string, owners?: string[] | null, max?: number]) => withTenant(tenantId, (tx) => search(tx, ...args));

/** Per function: ids of tenant A's records, one per owner, all named "Zentrix". */
const ids: Record<Fn, { u1: string; u2: string }> = { search_company_ids: { u1: "", u2: "" }, search_deal_ids: { u1: "", u2: "" }, search_people_ids: { u1: "", u2: "" } };

beforeAll(async () => {
  owner = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_OWNER });
  app = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(app);
  await owner.query("insert into tenants (id, name, slug) values ($1, 'A', 'search-a'), ($2, 'B', 'search-b'), ($3, 'Big', 'search-big') on conflict do nothing", [A, B, BIG]);
  await owner.query(`insert into "user" (id, name, email) values ($1, 'u', 's1@x.com'), ($2, 'u', 's2@x.com') on conflict do nothing`, [U1, U2]);
  for (const tenant of [A, B]) {
    await asTenant(tenant, async (c) => {
      const pipeline = (await c.query("insert into pipelines (id, tenant_id, name) values (gen_random_uuid(), $1, 'p') returning id", [tenant])).rows[0].id;
      const stage = (
        await c.query("insert into pipeline_stages (id, tenant_id, pipeline_id, name, position, probability_bps, kind) values (gen_random_uuid(), $1, $2, 's', 0, 0, 'open') returning id", [tenant, pipeline])
      ).rows[0].id;
      for (const [key, user] of [["u1", U1], ["u2", U2]] as const) {
        const company = await c.query("insert into companies (id, tenant_id, owner_id, name) values (gen_random_uuid(), $1, $2, 'Zentrix مرحبا') returning id", [tenant, user]);
        const person = await c.query("insert into people (id, tenant_id, owner_id, first_name) values (gen_random_uuid(), $1, $2, 'Zentrix مرحبا') returning id", [tenant, user]);
        const deal = await c.query(
          "insert into deals (id, tenant_id, owner_id, name, pipeline_id, stage_id, currency) values (gen_random_uuid(), $1, $2, 'Zentrix مرحبا', $3, $4, 'USD') returning id",
          [tenant, user, pipeline, stage],
        );
        if (tenant === A) {
          ids.search_company_ids[key] = company.rows[0].id;
          ids.search_people_ids[key] = person.rows[0].id;
          ids.search_deal_ids[key] = deal.rows[0].id;
        }
      }
    });
  }
});

afterAll(async () => {
  setAppDb(undefined);
  await asTenant(BIG, async (c) => void (await c.query("delete from people")));
  await app.$client.end();
  await owner.end();
});

describe.each(FNS)("%s", (fn) => {
  const both = () => [ids[fn].u1, ids[fn].u2].sort();

  it("may be executed by orbit_app only", async () => {
    const { rows } = await owner.query(
      `select has_function_privilege('orbit_app', p.oid, 'execute') as app, has_function_privilege('orbit_worker', p.oid, 'execute') as worker,
              exists (select from aclexplode(p.proacl) a where a.grantee = 0) as public
         from pg_proc p where p.oid = $1::regproc`,
      [`public.${fn}`],
    );
    expect(rows).toEqual([{ app: true, worker: false, public: false }]);
  });

  it("returns only the current tenant's ids, and none without a tenant", async () => {
    expect((await inTenant(A, fn, "%zentrix%"))!.sort()).toEqual(both());
    const other = (await inTenant(B, fn, "%zentrix%"))!;
    expect(other).toHaveLength(2);
    expect(other.filter((id) => both().includes(id))).toEqual([]);
    const c = await app.$client.connect();
    try {
      const call = async () => (await c.query(`select public.${fn}('%zentrix%', null, 100) as ids`)).rows[0].ids;
      await c.query("begin");
      expect(await call()).toEqual([]);
      await c.query("select set_config('app.tenant_id', '', true)");
      expect(await call()).toEqual([]);
    } finally {
      await c.query("rollback");
      c.release();
    }
  });

  it("narrows to the given owners", async () => {
    expect((await inTenant(A, fn, "%zentrix%", null))!.sort()).toEqual(both());
    expect(await inTenant(A, fn, "%zentrix%", [U1])).toEqual([ids[fn].u1]);
    expect(await inTenant(A, fn, "%zentrix%", [])).toEqual([]);
  });

  it("returns every match up to p_max, and NULL above it instead of a partial list", async () => {
    expect((await inTenant(A, fn, "%zentrix%", null, 2))!.sort()).toEqual(both());
    expect(await inTenant(A, fn, "%zentrix%", null, 1)).toBeNull();
  });

  it("returns NULL without three letters or digits in a row, in any script", async () => {
    for (const p of ["%ze%", "%a b%", "%\\%\\_\\\\%"]) expect(await inTenant(A, fn, p), p).toBeNull();
    expect((await inTenant(A, fn, "%مرحبا%"))!.sort()).toEqual(both());
  });
});

// Enough rows that a scan of the table costs more than the index.
const FILL: Record<Fn, { table: string; insert(c: pg.PoolClient): Promise<unknown> }> = {
  search_company_ids: {
    table: "companies",
    insert: (c) =>
      c.query(
        "insert into companies (id, tenant_id, owner_id, name, domain) select gen_random_uuid(), $1, $2, case i when 0 then 'Xqzvwk' else md5(i::text) end, md5((i + 1)::text) || '.com' from generate_series(0, 20000) i",
        [BIG, U1],
      ),
  },
  search_deal_ids: {
    table: "deals",
    insert: async (c) => {
      const pipeline = (await c.query("insert into pipelines (id, tenant_id, name) values (gen_random_uuid(), $1, 'p') returning id", [BIG])).rows[0].id;
      const stage = (
        await c.query("insert into pipeline_stages (id, tenant_id, pipeline_id, name, position, probability_bps, kind) values (gen_random_uuid(), $1, $2, 's', 0, 0, 'open') returning id", [BIG, pipeline])
      ).rows[0].id;
      await c.query(
        "insert into deals (id, tenant_id, owner_id, name, pipeline_id, stage_id, currency) select gen_random_uuid(), $1, $2, case i when 0 then 'Xqzvwk' else md5(i::text) end, $3, $4, 'USD' from generate_series(0, 20000) i",
        [BIG, U1, pipeline, stage],
      );
    },
  },
  search_people_ids: {
    table: "people",
    insert: (c) =>
      c.query(
        "insert into people (id, tenant_id, owner_id, first_name, last_name, email) select gen_random_uuid(), $1, $2, case i when 0 then 'Xqzvwk' else md5(i::text) end, md5((i + 1)::text), md5((i + 2)::text) || '@x.com' from generate_series(0, 20000) i",
        [BIG, U1],
      ),
  },
};

it.each(FNS)("%s reads its trigram index as orbit_app", async (fn) => {
  const { table, insert } = FILL[fn];
  await asTenant(BIG, async (c) => void (await insert(c)));
  // VACUUM too: it empties the GIN pending list, which otherwise makes the planner avoid the index right after a bulk insert.
  await owner.query(`vacuum analyze ${table}`);
  await withTenant(BIG, async (tx) => {
    const scans = async () => Number((await tx.execute(sql`select pg_stat_get_xact_numscans(${`public.${table}_search_idx`}::regclass) as n`)).rows[0]!.n);
    const before = await scans();
    expect(await search(tx, fn, "%xqzvwk%")).toHaveLength(1);
    expect(await scans()).toBeGreaterThan(before);
  });
}, 60_000);
