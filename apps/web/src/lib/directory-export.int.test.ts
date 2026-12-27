import { fileURLToPath } from "node:url";
import { eq, sql } from "drizzle-orm";
import { appDb, auditLog, memberships, ownerDb, type Db } from "@orbit/db";
import { defaultRoleGrants, withTenant, type Grant, type RequestContext } from "@orbit/core";
import { createFieldDefinition } from "@orbit/core/custom-fields";
import { setAppDb } from "@orbit/core/testing";
import { createOrganization } from "@orbit/module-org/service";
import { archiveCompany, createCompany, createPerson } from "@orbit/module-directory/service";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { exportCompanies, exportPeople } from "./directory-export";

// The session is the only thing faked: the request context is swapped per test, everything below it is real.
const state = vi.hoisted(() => ({ ctx: undefined as unknown, auditFails: false, pages: 0, onPage: undefined as (() => void) | undefined }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("./auth", () => ({ auth: { api: { getSession: async () => null } } }));
vi.mock("./request-context", async (original) => {
  const actual = await original<typeof import("./request-context")>();
  return { getRequestContext: async () => state.ctx ?? actual.getRequestContext() };
});
vi.mock("@orbit/module-directory/service", async (original) => {
  const actual = await original<typeof import("@orbit/module-directory/service")>();
  return {
    ...actual,
    listCompanies: async (...args: Parameters<typeof actual.listCompanies>) => {
      const page = await actual.listCompanies(...args);
      state.pages++;
      state.onPage?.();
      return page;
    },
    recordPersonExport: async (...args: Parameters<typeof actual.recordPersonExport>) => {
      if (state.auditFails) throw new Error("audit write failed");
      return actual.recordPersonExport(...args);
    },
    recordCompanyExport: async (...args: Parameters<typeof actual.recordCompanyExport>) => {
      if (state.auditFails) throw new Error("audit write failed");
      return actual.recordCompanyExport(...args);
    },
  };
});

process.loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));

let db: Db;

beforeAll(() => {
  db = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(db);
});

afterAll(async () => {
  setAppDb(undefined);
  await db.$client.end();
});

beforeEach(() => {
  state.ctx = undefined;
  state.auditFails = false;
  state.pages = 0;
  state.onPage = undefined;
});

const ALL: Grant[] = ["company", "person"].flatMap((k) =>
  ["read", "create", "archive"].map((a) => ({ permission: `directory.${k}.${a}`, scope: "all" as const })),
);

async function newUser(name: string): Promise<string> {
  const id = `exp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await db.$client.query(`insert into "user" (id, name, email) values ($1, $2, $3)`, [id, name, `${id}@x.com`]);
  return id;
}

async function tenant(): Promise<RequestContext> {
  const userId = await newUser("Export Owner");
  const { tenantId } = await createOrganization({ userId, name: `Org ${userId}` });
  return { userId, tenantId, grants: [...ALL, { permission: "org.member.read", scope: "all" }], teamUserIds: [], via: "ui" };
}

/** As the button on a page of `org`; by default the active organization. */
const get = (kind: "companies" | "people", query = "", init?: RequestInit, org = (state.ctx as RequestContext | undefined)?.tenantId ?? "") =>
  (kind === "companies" ? exportCompanies : exportPeople)(new Request(`http://app.test/directory/${kind}/export?${query}&org=${org}`, init));

/** CSV body split into lines, BOM and header removed. */
async function dataLines(res: Response): Promise<string[]> {
  return (await res.text()).split("\r\n").slice(1).filter(Boolean);
}

const audits = async (ctx: RequestContext, action: string) =>
  (await withTenant(ctx.tenantId, (tx) => tx.select().from(auditLog).where(eq(auditLog.action, action)))).map(
    (a) => a.after as { count: number; view: Record<string, unknown> },
  );

describe("directory CSV export", () => {
  it("returns a BOM, translated headers, guarded cells, download headers and one audit entry", async () => {
    const ctx = await tenant();
    await createCompany(ctx, { name: "=HYPERLINK(1)", industry: "Retail", address: { city: "Pune" } });
    state.ctx = ctx;

    const res = await get("companies");
    const bytes = new Uint8Array(await res.clone().arrayBuffer());
    const text = await res.text();

    expect(res.status).toBe(200);
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("content-disposition")).toMatch(/^attachment; filename="companies-\d{4}-\d{2}-\d{2}\.csv"$/);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-orbit-export-truncated")).toBeNull();
    const [header, row] = text.split("\r\n");
    expect(header).toMatch(/^Name,Domain,/);
    expect(row).toMatch(/^"?'=HYPERLINK\(1\)"?,/);
    expect(row).toContain("Pune");
    expect(row).toContain("Export Owner");
    expect((await audits(ctx, "company.exported")).map((a) => a.count)).toEqual([1]);
  });

  it("uses the list's filters, sort and archived handling; hostile values never widen or 500", async () => {
    const ctx = await tenant();
    const acme = await createCompany(ctx, { name: "Acme" });
    await createCompany(ctx, { name: "Beta" });
    const old = await createCompany(ctx, { name: "Old" });
    await archiveCompany(ctx, { id: old.id });
    await createPerson(ctx, { firstName: "Ann", companyId: acme.id });
    await createPerson(ctx, { firstName: "Bob" });
    state.ctx = ctx;
    const names = async (kind: "companies" | "people", q: string) =>
      (await dataLines(await get(kind, q))).map((l) => l.split(",")[0]);

    expect(await names("companies", "dir=desc")).toEqual(["Beta", "Acme"]);
    expect(await names("companies", "q=acm")).toEqual(["Acme"]);
    expect(await names("companies", "q=acm&q=beta")).toEqual(["Acme"]); // first value, as the list page
    expect(await names("companies", "archived=true&sort=name")).toContain("Old");
    expect(await names("companies", "sort=drop%20table&owner=everyone&limit=9999&cursor=zzz&__proto__=x")).toEqual(["Acme", "Beta"]);
    expect(await names("people", `company=${acme.id}`)).toEqual(["Ann"]);
    expect(await names("people", "company=not-a-uuid")).toEqual(["Ann", "Bob"]);
    expect(await names("people", "company=00000000-0000-4000-8000-000000000000")).toEqual(["Ann", "Bob"]);
    expect((await dataLines(await get("people", `company=${acme.id}`)))[0]).toContain("Acme");

    for (const kind of ["companies", "people"] as const) {
      expect((await get(kind, "q=a%00b")).status).toBe(400);
    }
  });

  it("applies record scope and tenant isolation", async () => {
    const ctx = await tenant();
    const other = await tenant();
    const mate = await newUser("Mate");
    await createCompany(ctx, { name: "Mine" });
    await createCompany({ ...ctx, userId: mate }, { name: "Theirs" });
    await createCompany(other, { name: "Foreign" });
    await createPerson(other, { firstName: "Foreigner" });

    state.ctx = { ...ctx, grants: [{ permission: "directory.company.read", scope: "own" }] };
    expect((await dataLines(await get("companies", "owner=team"))).map((l) => l.split(",")[0])).toEqual(["Mine"]);
    state.ctx = ctx;
    expect((await (await get("companies")).text())).not.toContain("Foreign");
    expect(await dataLines(await get("people"))).toEqual([]);
  });

  it("writes exactly one person audit entry with the real count, also for an empty export", async () => {
    const ctx = await tenant();
    state.ctx = ctx;
    await get("people");
    expect((await audits(ctx, "person.exported")).map((a) => a.count)).toEqual([0]);

    const other = await tenant();
    for (const firstName of ["Ann", "Bob", "Cy"]) await createPerson(other, { firstName });
    state.ctx = other;
    await get("people");
    expect((await audits(other, "person.exported")).map((a) => a.count)).toEqual([3]);
  });

  it("shows no other member's name to a caller without org.member.read", async () => {
    const ctx = await tenant();
    const mate = await newUser("Secret Mate");
    await withTenant(ctx.tenantId, (tx) => tx.insert(memberships).values({ tenantId: ctx.tenantId, userId: mate }));
    for (const who of [ctx, { ...ctx, userId: mate }]) {
      await createCompany(who, { name: `Co of ${who.userId}` });
      await createPerson(who, { firstName: "P" });
    }
    const files = async (grants: Grant[]) => {
      state.ctx = { ...ctx, grants };
      return (await (await get("companies")).text()) + (await (await get("people")).text());
    };

    expect(await files(ctx.grants)).toContain("Secret Mate"); // control: the name can appear
    for (const scope of ["own", "all"] as const) {
      const text = await files([
        { permission: "directory.company.read", scope },
        { permission: "directory.person.read", scope },
      ]);
      expect(text).not.toContain("Secret Mate");
    }
  });

  it("pages people under own scope and leaves a hidden company's name empty", async () => {
    const ctx = await tenant();
    const mate = await newUser("Mate");
    const hidden = await createCompany({ ...ctx, userId: mate }, { name: "Hidden Holdings" });
    const insert = (owner: string, prefix: string, n: number) =>
      withTenant(ctx.tenantId, (tx) =>
        tx.execute(sql`insert into people (id, tenant_id, owner_id, first_name, company_id)
          select gen_random_uuid(), ${ctx.tenantId}, ${owner}, ${prefix}::text || g, ${hidden.id}::uuid from generate_series(1, ${n}::int) g`),
      );
    await insert(ctx.userId!, "Own", 150);
    await insert(mate, "Other", 5);
    state.ctx = {
      ...ctx,
      grants: [
        { permission: "directory.company.read", scope: "own" },
        { permission: "directory.person.read", scope: "own" },
      ],
    };

    const res = await get("people");
    const lines = await dataLines(res);
    const names = lines.map((l) => l.split(",")[0]!);
    expect(new Set(names).size).toBe(150);
    expect(names).toHaveLength(150);
    expect(names.every((n) => n.startsWith("Own"))).toBe(true);
    expect(lines.join()).not.toContain("Hidden Holdings");
    expect((await audits(ctx, "person.exported")).map((a) => a.count)).toEqual([150]);
  });

  it("stops paging when the request is aborted: no file, no audit entry", async () => {
    const ctx = await tenant();
    await withTenant(ctx.tenantId, (tx) =>
      tx.execute(sql`insert into companies (id, tenant_id, owner_id, name)
        select gen_random_uuid(), ${ctx.tenantId}, ${ctx.userId}, 'Co ' || g from generate_series(1, 250) g`),
    );
    state.ctx = ctx;
    for (const abortAtPage of [1, 3]) {
      const abort = new AbortController();
      state.pages = 0;
      state.onPage = () => {
        if (state.pages === abortAtPage) abort.abort();
      };
      const res = await get("companies", "", { signal: abort.signal });
      expect(state.pages).toBe(abortAtPage);
      expect(res.ok).toBe(false);
      expect(await res.text()).toBe("");
    }
    expect(await audits(ctx, "company.exported")).toEqual([]);
  });

  it("refuses a cross-site request before reading anything; other and missing values work", async () => {
    const headers = (site: string) => ({ headers: { "sec-fetch-site": site } });
    // No session: a 403, not the login redirect, shows that nothing was looked up.
    for (const kind of ["companies", "people"] as const) expect((await get(kind, "", headers("cross-site"))).status).toBe(403);
    const ctx = await tenant();
    state.ctx = ctx;
    expect((await get("companies", "", headers("cross-site"))).status).toBe(403);
    expect(state.pages).toBe(0);
    expect(await audits(ctx, "company.exported")).toEqual([]);
    for (const site of ["same-origin", "same-site", "none"]) expect((await get("companies", "", headers(site))).status).toBe(200);
  });

  it("refuses a page that shows another organization, or none, and exports nothing", async () => {
    const shown = await tenant();
    const ctx = await tenant();
    state.ctx = ctx;
    for (const kind of ["companies", "people"] as const) {
      for (const org of [shown.tenantId, "", `${shown.tenantId}&org=${ctx.tenantId}`]) {
        const res = await get(kind, "", undefined, org);
        expect(res.status).toBe(403);
        expect(res.headers.get("x-orbit-org-switched")).toBe("1");
        expect(await res.text()).toBe("");
      }
    }
    expect(state.pages).toBe(0);
    for (const who of [ctx, shown]) {
      expect(await audits(who, "company.exported")).toEqual([]);
      expect(await audits(who, "person.exported")).toEqual([]);
    }
  });

  it("answers HEAD without exporting or auditing", async () => {
    const ctx = await tenant();
    state.ctx = ctx;
    for (const kind of ["companies", "people"] as const) {
      const res = await get(kind, "", { method: "HEAD" });
      expect(res.status).toBe(200);
      expect(res.body).toBeNull();
    }
    expect(state.pages).toBe(0);
    expect(await audits(ctx, "company.exported")).toEqual([]);
    expect(await audits(ctx, "person.exported")).toEqual([]);
  });

  it("answers 403 without the read grant and writes nothing", async () => {
    const ctx = await tenant();
    state.ctx = { ...ctx, grants: [] };
    for (const kind of ["companies", "people"] as const) {
      const res = await get(kind);
      expect(res.status).toBe(403);
      expect(await res.text()).toBe("");
    }
    expect(await audits(ctx, "company.exported")).toEqual([]);
    expect(await audits(ctx, "person.exported")).toEqual([]);
  });

  it("answers 401 without a session: a redirect would save the login page as the file", async () => {
    for (const kind of ["companies", "people"] as const) {
      const res = await get(kind);
      expect(res.status).toBe(401);
      expect(await res.text()).toBe("");
    }
  });

  it("does not hide a failed audit write", async () => {
    state.ctx = await tenant();
    state.auditFails = true;
    await expect(get("companies")).rejects.toThrow("audit write failed");
    await expect(get("people")).rejects.toThrow("audit write failed");
  });

  it("stops at 10,000 rows and flags truncation only when more exist", async () => {
    const ctx = await tenant();
    const insert = (from: number, to: number) =>
      withTenant(ctx.tenantId, (tx) =>
        tx.execute(sql`insert into companies (id, tenant_id, owner_id, name)
          select gen_random_uuid(), ${ctx.tenantId}, ${ctx.userId}, 'Co ' || g from generate_series(${from}::int, ${to}::int) g`),
      );
    state.ctx = ctx;

    await insert(1, 10_000);
    const full = await get("companies");
    expect(full.headers.get("x-orbit-export-truncated")).toBeNull();
    const names = (await dataLines(full)).map((l) => l.split(",")[0]);
    expect(names).toHaveLength(10_000);
    expect(new Set(names).size).toBe(10_000);

    await insert(10_001, 10_001);
    const capped = await get("companies");
    expect(capped.headers.get("x-orbit-export-truncated")).toBe("1");
    const cappedNames = (await dataLines(capped)).map((l) => l.split(",")[0]);
    expect(cappedNames).toHaveLength(10_000);
    expect(new Set(cappedNames).size).toBe(10_000);
    expect((await audits(ctx, "company.exported")).map((a) => a.count)).toEqual([10_000, 10_000]);
  }, 60_000);
});

describe("export refused with a valid session", () => {
  it("answers 403, not 401: only a missing session sends the user to log in", async () => {
    const redirected = (to: string) => Object.assign(new Error("NEXT_REDIRECT"), { digest: `NEXT_REDIRECT;replace;${to};307;` });
    for (const [to, status] of [["/no-organization", 403], ["/login", 401]] as const) {
      const rejected = Promise.reject(redirected(to));
      rejected.catch(() => {});
      state.ctx = rejected as unknown as RequestContext;
      expect((await get("companies")).status).toBe(status);
    }
    state.ctx = undefined;
  });
});

describe("export limit", () => {
  const setUsed = (ctx: RequestContext, used: number) =>
    withTenant(ctx.tenantId, (tx) =>
      tx.execute(sql`insert into usage_counters (tenant_id, user_id, action, window_start, used) values (${ctx.tenantId}, ${ctx.userId}, 'directory.export', now() - interval '45 minutes', ${used})
        on conflict (tenant_id, user_id, action) do update set window_start = excluded.window_start, used = excluded.used`),
    );
  const used = (ctx: RequestContext) =>
    withTenant(ctx.tenantId, async (tx) =>
      ((await tx.execute(sql`select used from usage_counters where user_id = ${ctx.userId} and action = 'directory.export'`)).rows[0] as { used: number } | undefined)?.used ?? 0,
    );

  it("answers 429 with Retry-After over 20 exports, companies and people together, before any row is read", async () => {
    const ctx = await tenant();
    await createCompany(ctx, { name: "Acme" });
    state.ctx = ctx;
    await setUsed(ctx, 19);
    expect((await get("people")).status).toBe(200);

    const res = await get("companies");
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(890);
    expect(Number(res.headers.get("retry-after"))).toBeLessThanOrEqual(900);
    expect(await res.text()).toBe("");
    expect(state.pages).toBe(0);
    expect(await audits(ctx, "company.exported")).toHaveLength(0);
    expect(await used(ctx)).toBe(20);
  });

  it("cannot be passed by parallel downloads", async () => {
    const ctx = await tenant();
    state.ctx = ctx;
    await setUsed(ctx, 18);
    const statuses = (await Promise.all([1, 2, 3, 4, 5].map(() => get("companies")))).map((r) => r.status);
    expect(statuses.sort()).toEqual([200, 200, 429, 429, 429]);
  });

  it("is not used by HEAD or by a refused request", async () => {
    const ctx = await tenant();
    state.ctx = ctx;
    await get("companies", "", { method: "HEAD" });
    await get("companies", "", { headers: { "sec-fetch-site": "cross-site" } });
    await get("companies", "q=%00");
    state.ctx = { ...ctx, grants: [] };
    expect((await get("companies")).status).toBe(403);
    expect(await used(ctx)).toBe(0);
  });
});

describe("directory CSV export with custom field filters", () => {
  it("applies the list's filters and audits only the ones it applied", async () => {
    const ctx = await tenant();
    const admin = { ...ctx, grants: defaultRoleGrants("owner") };
    await createFieldDefinition(admin, { objectType: "company", label: "VIP", type: "boolean" });
    await createFieldDefinition(admin, { objectType: "person", label: "VIP", type: "boolean" });
    await createCompany(admin, { name: "Acme", customFields: { vip: true } });
    await createCompany(admin, { name: "Beta", customFields: { vip: false } });
    await createPerson(admin, { firstName: "Ann", customFields: { vip: true } });
    await createPerson(admin, { firstName: "Bob" });
    state.ctx = ctx;

    for (const [kind, matching] of [["companies", "Acme"], ["people", "Ann"]] as const) {
      const lines = await dataLines(await get(kind, "cf=vip:true,nope:1,vip:maybe"));
      expect(lines).toHaveLength(1);
      expect(lines[0]).toContain(matching);
      expect(await dataLines(await get(kind, "cf=nope:1"))).toHaveLength(2);
    }
    for (const action of ["company.exported", "person.exported"]) {
      const views = (await audits(ctx, action)).map((a) => a.view.cf);
      expect(views).toHaveLength(2);
      expect(views).toContainEqual(["vip:true"]);
      expect(views).toContainEqual(undefined);
    }
  }, 60_000);

  it("does not call the Ctrl+K search functions", async () => {
    const ctx = await tenant();
    await createCompany(ctx, { name: "Acme Corp" });
    await createPerson(ctx, { firstName: "Acme" });
    state.ctx = ctx;
    const owner = ownerDb(process.env.DATABASE_URL_TEST_OWNER);
    const functions = sql.raw("public.search_company_ids(text, text[], integer), public.search_people_ids(text, text[], integer)");
    try {
      await owner.execute(sql`revoke execute on function ${functions} from orbit_app`);
      for (const kind of ["companies", "people"] as const) expect(await dataLines(await get(kind, "q=acme"))).toHaveLength(1);
    } finally {
      await owner.execute(sql`grant execute on function ${functions} to orbit_app`);
      await owner.$client.end();
    }
  });
});
