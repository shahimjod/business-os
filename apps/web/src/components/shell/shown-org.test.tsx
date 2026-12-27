import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import CurrenciesPage from "../../app/(app)/settings/currencies/page";
import MembersPage from "../../app/(app)/settings/members/page";
import OrganizationPage from "../../app/(app)/settings/organization/page";
import { ShownOrgProvider, useOrgAction } from "./shown-org";

// The settings below name no record of their organization, so only the page knows which one its values came from.
const page = vi.hoisted(() => ({ builtFor: "", write: (async () => {}) as () => Promise<unknown>, View: (): null => null }));
const action = vi.fn(async (_shownOrg: string) => ({ ok: true as const, data: null }));

vi.mock("@/lib/settings-guard", () => ({ guardPage: async () => ({ ctx: { tenantId: page.builtFor, userId: "me" }, can: () => true }) }));
vi.mock("@orbit/module-org/service", () => ({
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
  renderToStaticMarkup(<ShownOrgProvider value={{ tenantId: "org-a", refuse: () => {} }}>{await Page()}</ShownOrgProvider>);
  await page.write();
  return action.mock.calls[0]![0];
}

describe.each([
  ["organization", OrganizationPage],
  ["currencies", CurrenciesPage],
  ["members", MembersPage],
])("%s settings", (_name, Page) => {
  it("write for the organization in the header", async () => {
    expect(await sentBy(Page, "org-a")).toBe("org-a");
  });

  // "" is no organization: `inShownOrg` refuses it with the usual message, and the page reloads.
  it("do not write what was built for another organization", async () => {
    expect(await sentBy(Page, "org-b")).toBe("");
  });
});
