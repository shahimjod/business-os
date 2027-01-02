import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { t } from "@orbit/core/i18n";
import type { ActionResult } from "../../lib/action-result";
import CurrenciesPage from "../../app/(app)/settings/currencies/page";
import MembersPage from "../../app/(app)/settings/members/page";
import OrganizationPage from "../../app/(app)/settings/organization/page";
import { BuiltFor, ShownOrgProvider, useOrgAction } from "./shown-org";

// The settings below name no record of their organization, so only the page knows which one its values came from.
const page = vi.hoisted(() => ({ builtFor: "", write: (async () => {}) as () => Promise<unknown>, View: (): null => null }));
// Refuses like `inShownOrg` for any organization but the active one, org-a.
const action = vi.fn(async (shownOrg: string): Promise<ActionResult<null>> =>
  shownOrg === "org-a" ? { ok: true as const, data: null } : { ok: false as const, orgSwitched: true, toast: t("errors.orgSwitched") },
);
const refuse = vi.fn();

vi.mock("@/lib/settings-guard", () => ({ guardPage: async () => ({ ctx: { tenantId: page.builtFor, userId: "me" }, can: () => true }) }));
vi.mock("@orbit/module-org/service", () => ({
  currentZoneName: (zone: string) => zone,
  timeZones: [],
  getOrganization: async () => ({}),
  listCurrencies: async () => [],
  listInvitations: async () => [],
  listMembers: async () => [],
  listRoles: async () => [],
}));
vi.mock("@/components/shell/shown-org", () => import("./shown-org"));
vi.mock("@/components/settings/organization-form", () => ({ OrganizationForm: () => <page.View /> }));
vi.mock("@/components/settings/currencies-view", () => ({ CurrenciesView: () => <page.View /> }));
vi.mock("@/components/settings/members-view", () => ({ MembersView: () => <page.View /> }));

page.View = function View() {
  page.write = useOrgAction(action);
  return null;
};

/** What the server action gets as the shown organization when the page built for `builtFor` writes under the header of org-a. */
async function sentBy(Page: () => Promise<ReactNode>, builtFor: string) {
  page.builtFor = builtFor;
  action.mockClear();
  refuse.mockClear();
  renderToStaticMarkup(<ShownOrgProvider value={{ tenantId: "org-a", refuse }}>{await Page()}</ShownOrgProvider>);
  const result = await page.write();
  return { sent: action.mock.calls[0]![0], result };
}

describe.each([
  ["organization", OrganizationPage],
  ["currencies", CurrenciesPage],
  ["members", MembersPage],
])("%s settings", (_name, Page) => {
  it("write for the organization in the header", async () => {
    expect((await sentBy(Page, "org-a")).sent).toBe("org-a");
  });

  // "" is no organization: `inShownOrg` refuses it. The active one did not change, so the message must not say so.
  it("do not write what was built for another organization", async () => {
    const { sent, result } = await sentBy(Page, "org-b");
    expect(sent).toBe("");
    expect(result).toMatchObject({ ok: false, toast: t("errors.pageOutdated") });
    expect(refuse).toHaveBeenCalledWith(true);
  });
});

// The key is what makes React drop the form values of B when the same place shows A's page.
it("BuiltFor remounts its page for another organization", () => {
  const keys: (string | null)[] = [];
  function Probe() {
    keys.push(BuiltFor({ tenantId: "org-a" }).key, BuiltFor({ tenantId: "org-b" }).key);
    return null;
  }
  renderToStaticMarkup(<Probe />);
  expect(keys).toEqual(["org-a", "org-b"]);
});
