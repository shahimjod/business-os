import { can, type Grant } from "@orbit/core";
import { describe, expect, it } from "vitest";
import { currentHref, navPages, navRegistry, SHELL_PERMISSIONS, shellPermissions, visibleNav } from "./nav-registry";

const nav = (allowed: string[]) => Object.fromEntries(visibleNav(allowed).map((m) => [m.id, m.pages?.map((p) => p.href) ?? m.href]));

describe("visibleNav", () => {
  it("shows Home and My account when the user holds no shell permission", () => {
    expect(nav([])).toEqual({ home: "/", settings: ["/settings/account"] });
  });

  it("lists the pages of a module the user may read, each by its own right", () => {
    expect(nav(["directory.company.read"])).toEqual({ home: "/", sales: ["/directory/companies"], settings: ["/settings/account"] });
    expect(nav(["crm.deal.read"]).sales).toEqual(["/crm", "/crm/deals/board", "/crm/deals"]);
    expect(nav(["crm.task.read"]).sales).toEqual(["/crm/tasks", "/crm/tasks/calendar"]);
    expect(nav(["finance.books.view"]).finance).toEqual(["/finance", "/finance/accounts", "/finance/journal"]);
    expect(nav(["org.settings.read"]).settings).toEqual(["/settings/organization", "/settings/currencies", "/settings/tax-rates", "/settings/account"]);
    expect(nav(["org.settings.read", "org.member.read"]).settings).toEqual(["/settings/organization", "/settings/members", "/settings/teams", "/settings/currencies", "/settings/tax-rates", "/settings/account"]);
  });

  it("puts companies and people between the overview and the deals", () => {
    expect(nav(SHELL_PERMISSIONS).sales).toEqual(["/crm", "/directory/companies", "/directory/people", "/crm/deals/board", "/crm/deals", "/crm/tasks", "/crm/tasks/calendar"]);
  });

  it("offers the + of a page only with the right to create", () => {
    const creates = (allowed: string[]) => visibleNav(allowed).flatMap((m) => m.pages ?? []).flatMap((p) => (p.create ? [p.create.href] : []));
    expect(creates(["crm.deal.read", "crm.task.read", "directory.company.read"])).toEqual([]);
    expect(creates(["crm.deal.read", "crm.deal.create"])).toEqual(["/crm/deals?new=1"]);
    expect(creates(["crm.deal.create"])).toEqual([]); // no + without the page itself
    expect(creates(SHELL_PERMISSIONS)).toEqual(["/directory/companies?new=1", "/directory/people?new=1", "/crm/deals?new=1", "/crm/tasks?new=1"]);
  });

  it("offers Finance only for scope all, as its pages do; other modules for any scope", () => {
    const modules = (scope: Grant["scope"]) => {
      const grants: Grant[] = [{ permission: "finance.books.view", scope }, { permission: "crm.deal.read", scope }];
      return Object.keys(nav(shellPermissions((p) => can(grants, p))));
    };
    for (const scope of ["own", "team"] as const) expect(modules(scope)).toEqual(["home", "sales", "settings"]);
    expect(modules("all")).toEqual(["home", "sales", "finance", "settings"]);
  });
});

it("knows every permission the shell checks", () => {
  expect(SHELL_PERMISSIONS).toEqual(
    expect.arrayContaining(["org.settings.read", "org.member.read", "org.member.invite", "org.team.manage", "directory.company.read", "directory.company.create", "directory.person.create", "crm.deal.read", "crm.deal.create", "crm.task.read", "crm.task.create", "finance.books.view"]),
  );
});

it.each([
  ["/", "/"],
  ["/crm", "/crm"],
  ["/crm/deals", "/crm/deals"],
  ["/crm/deals/abc", "/crm/deals"],
  ["/crm/deals/board", "/crm/deals/board"],
  ["/crm/tasks/calendar", "/crm/tasks/calendar"],
  ["/directory/companies/duplicates", "/directory/companies"],
  ["/finance/accounts", "/finance/accounts"],
  ["/finance/journal/abc", "/finance/journal"],
  ["/settings/tax-rates/abc", "/settings/tax-rates"],
  ["/settings/account", "/settings/account"],
  ["/settings/unknown", null],
  ["/activity", null],
])("the page %s is on the link %s", (path, href) => expect(currentHref(path)).toBe(href));

it("lists every sidebar page once for the palette, each with its own permission", () => {
  const pages = navPages();
  expect(pages.map((p) => p.href)).toEqual(navRegistry.flatMap((m) => m.pages?.map((p) => p.href) ?? [m.href]));
  expect(new Set(pages.map((p) => p.href)).size).toBe(pages.length);
  expect(pages.find((p) => p.href === "/crm/tasks")).toMatchObject({ label: "nav.tasks", permission: "crm.task.read", section: "nav.sales" });
  expect(pages.find((p) => p.href === "/settings/members")).toMatchObject({ permission: "org.member.read", section: "nav.settings" });
});
