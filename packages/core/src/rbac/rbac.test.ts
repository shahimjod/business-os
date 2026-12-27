import { PgDialect, pgTable, text } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { can } from "./can";
import { defaultRoleGrants } from "./default-roles";
import { allPermissions, registerPermissions } from "./permissions";
import { scopeFilter, scopeOwnerIds } from "./scope";

const col = pgTable("t", { owner: text("owner") }).owner;
const render = (q: ReturnType<typeof scopeFilter>) => new PgDialect().sqlToQuery(q!);

describe("can", () => {
  it("module wildcard", () => {
    expect(can([{ permission: "org.*", scope: "all" }], "org.member.invite")).toBe("all");
  });
  it("two-segment prefix wildcard", () => {
    const g = [{ permission: "org.member.*", scope: "team" as const }];
    expect(can(g, "org.member.invite")).toBe("team");
    expect(can(g, "org.settings.read")).toBeNull();
  });
  it("global wildcard and exact", () => {
    expect(can([{ permission: "*", scope: "own" }], "x.y.z")).toBe("own");
    expect(can([{ permission: "org.audit.read", scope: "own" }], "org.audit.read")).toBe("own");
  });
  it("wildcard is prefix-only, no partial segment match", () => {
    expect(can([{ permission: "or.*", scope: "all" }], "org.member.read")).toBeNull();
  });
  it("widest scope wins", () => {
    const g = [
      { permission: "org.member.read", scope: "own" as const },
      { permission: "org.*", scope: "team" as const },
    ];
    expect(can(g, "org.member.read")).toBe("team");
    expect(can([...g, { permission: "*", scope: "all" }], "org.member.read")).toBe("all");
  });
  it("unknown -> null", () => {
    expect(can([{ permission: "org.*", scope: "all" }], "crm.contact.read")).toBeNull();
    expect(can([], "org.settings.read")).toBeNull();
  });
});

describe("registry", () => {
  it("org permissions registered", () => {
    expect(allPermissions()).toEqual(expect.arrayContaining(["org.settings.read", "org.member.invite", "org.audit.read"]));
  });
  it("idempotent for same module", () => {
    registerPermissions("tst", ["tst.a.read"]);
    registerPermissions("tst", ["tst.a.read"]);
    expect(allPermissions().filter((p) => p === "tst.a.read")).toHaveLength(1);
  });
  it("rejects wrong prefix and malformed", () => {
    expect(() => registerPermissions("tst", ["other.a.read"])).toThrow();
    expect(() => registerPermissions("tst", ["tst.a"])).toThrow();
    expect(() => registerPermissions("tst", ["tst.a.b.c"])).toThrow();
    expect(() => registerPermissions("tst", ["tst.A.read"])).toThrow();
    expect(() => registerPermissions("tst", ["tst..read"])).toThrow();
  });
  it("allPermissions returns a copy", () => {
    allPermissions().push("junk.x.y");
    expect(allPermissions()).not.toContain("junk.x.y");
  });
});

describe("scopeFilter", () => {
  const ctx = { userId: "u1", teamUserIds: ["u2", "u3"] };
  it("own", () => {
    const q = render(scopeFilter(ctx, "own", col));
    expect(q.sql).toBe('"t"."owner" = $1');
    expect(q.params).toEqual(["u1"]);
  });
  it("team", () => {
    const q = render(scopeFilter(ctx, "team", col));
    expect(q.sql).toBe('"t"."owner" in ($1, $2, $3)');
    expect(q.params).toEqual(["u1", "u2", "u3"]);
  });
  it("team with no teammates reduces to own", () => {
    const q = render(scopeFilter({ userId: "u1", teamUserIds: [] }, "team", col));
    expect(q.sql).toBe('"t"."owner" = $1');
  });
  it("all", () => {
    expect(scopeFilter(ctx, "all", col)).toBeUndefined();
  });
});

describe("scopeOwnerIds", () => {
  it("covers every owner, the team, the caller, or nobody without a user", () => {
    const ctx = { userId: "u1", teamUserIds: ["u2", "u1"] };
    expect(scopeOwnerIds(ctx, "all")).toBeNull();
    expect(scopeOwnerIds(ctx, "team")).toEqual(["u1", "u2"]);
    expect(scopeOwnerIds(ctx, "own")).toEqual(["u1"]);
    expect(scopeOwnerIds({ userId: null, teamUserIds: ["u2"] }, "team")).toEqual([]);
  });
});

describe("defaultRoleGrants", () => {
  it("owner/admin wildcard all", () => {
    expect(defaultRoleGrants("owner")).toEqual([{ permission: "*", scope: "all" }]);
    expect(defaultRoleGrants("admin")).toEqual([{ permission: "*", scope: "all" }]);
  });
  it("viewer is read-only", () => {
    const g = defaultRoleGrants("viewer");
    expect(g.length).toBeGreaterThan(0);
    expect(g.every((x) => x.permission.endsWith(".read") && x.scope === "all")).toBe(true);
    expect(g.some((x) => /\.(create|update|invite|remove|manage)$/.test(x.permission))).toBe(false);
  });
  it("member reads org.member.read, not invite", () => {
    const p = defaultRoleGrants("member").map((x) => x.permission);
    expect(p).toContain("org.member.read");
    expect(p).not.toContain("org.member.invite");
  });
  it("member gets memberWritable at own", () => {
    registerPermissions("mw", ["mw.note.read", "mw.note.create", "mw.note.delete"], ["mw.note.create"]);
    const g = defaultRoleGrants("member");
    expect(g).toContainEqual({ permission: "mw.note.create", scope: "own" });
    expect(g).toContainEqual({ permission: "mw.note.read", scope: "all" });
    expect(g.map((x) => x.permission)).not.toContain("mw.note.delete");
  });
  it("does not mutate registry or share arrays", () => {
    const before = allPermissions();
    const a = defaultRoleGrants("owner");
    a.push({ permission: "x.y.z", scope: "own" });
    a[0]!.scope = "own";
    expect(defaultRoleGrants("owner")).toEqual([{ permission: "*", scope: "all" }]);
    expect(allPermissions()).toEqual(before);
  });
  it("respects explicit permissions list", () => {
    const g = defaultRoleGrants("viewer", ["a.b.read", "a.b.create"]);
    expect(g).toEqual([{ permission: "a.b.read", scope: "all" }]);
  });
});

describe("finance permissions", () => {
  const perms = ["document.view", "document.write", "document.issue", "payment.record", "books.view", "books.manage"].map((p) => `finance.${p}`);
  it("are registered", () => {
    expect(allPermissions().filter((p) => p.startsWith("finance.")).sort()).toEqual([...perms].sort());
  });
  it("member and viewer get none of them", () => {
    for (const role of ["member", "viewer"] as const) {
      expect(defaultRoleGrants(role).filter((g) => g.permission.startsWith("finance."))).toEqual([]);
      for (const p of perms) expect(can(defaultRoleGrants(role), p)).toBeNull();
    }
  });
  it("accountant is a member with all of finance and the tax rates", () => {
    const g = defaultRoleGrants("accountant");
    expect(g).toEqual([...defaultRoleGrants("member"), { permission: "finance.*", scope: "all" }, { permission: "org.tax.manage", scope: "all" }]);
    for (const p of perms) expect(can(g, p)).toBe("all");
    for (const p of ["org.member.invite", "org.settings.update", "org.audit.values", "crm.pipeline.manage"]) expect(can(g, p)).toBeNull();
  });
});

describe("directory permissions", () => {
  const actions = ["read", "create", "update", "archive"];
  const perms = ["company", "person"].flatMap((r) => actions.map((a) => `directory.${r}.${a}`));
  it("are registered", () => {
    expect(allPermissions()).toEqual(expect.arrayContaining(perms));
  });
  it("member writes own, reads all; viewer reads only", () => {
    const member = defaultRoleGrants("member");
    const viewer = defaultRoleGrants("viewer");
    for (const r of ["company", "person"]) {
      expect(member).toContainEqual({ permission: `directory.${r}.read`, scope: "all" });
      for (const a of ["create", "update", "archive"]) expect(member).toContainEqual({ permission: `directory.${r}.${a}`, scope: "own" });
      expect(viewer.filter((g) => g.permission.startsWith(`directory.${r}.`))).toEqual([{ permission: `directory.${r}.read`, scope: "all" }]);
    }
  });
});
