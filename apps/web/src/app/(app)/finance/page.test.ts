import { expect, it, vi } from "vitest";
import { ForbiddenError, type Grant } from "@orbit/core";

const state = vi.hoisted(() => ({ grants: [] as unknown[] }));
vi.mock("../../../lib/request-context", () => ({ getRequestContext: async () => ({ tenantId: "t", userId: "u", grants: state.grants, teamUserIds: [], via: "ui" }) }));
vi.mock("next/navigation", () => ({ forbidden: () => { throw new Error("403"); } }));
vi.mock("@orbit/module-finance/service", () => ({ getBooks: async () => null }));
vi.mock("@orbit/module-org/service", () => ({ getOrganization: async () => { throw new ForbiddenError("org.settings.read"); } }));
vi.mock("@/lib/settings-guard", () => import("../../../lib/settings-guard"));
vi.mock("@/components/finance/guard", () => import("../../../components/finance/guard"));
vi.mock("@/components/finance/books-form", () => import("../../../components/finance/books-form"));
vi.mock("@/components/finance/books-overview", () => ({ BooksOverview: () => null }));
vi.mock("@/components/finance/books-setup", () => ({ BooksSetup: () => null }));
vi.mock("@/components/shell/shown-org", () => ({ BuiltFor: () => null }));

const { default: FinancePage } = await import("./page");
const grant = (permission: string): Grant => ({ permission, scope: "all" });

it("shows the 403 page to someone who manages the books but may not read the organization settings", async () => {
  state.grants = [grant("finance.books.view"), grant("finance.books.manage")];
  await expect(FinancePage()).rejects.toThrow("403");
});

it("needs no organization settings to read", async () => {
  state.grants = [grant("finance.books.view")];
  await expect(FinancePage()).resolves.toBeTruthy();
});
