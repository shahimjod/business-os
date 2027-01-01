import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { AccountsView, diffAccount, type AccountRow } from "./accounts-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/components/toaster", () => ({ useToast: () => () => {} }));
vi.mock("@/components/finance/amounts", () => import("../../../../components/finance/amounts"));
vi.mock("@/components/finance/changed-fields", () => import("../../../../components/finance/changed-fields"));
vi.mock("@/components/money", () => import("../../../../components/money"));
vi.mock("@/components/module/list-page", () => import("../../../../components/module/list-page"));
vi.mock("@/components/settings/check-field", () => import("../../../../components/settings/check-field"));
vi.mock("@/components/shell/shown-org", () => import("../../../../components/shell/shown-org"));
vi.mock("@/components/use-return-focus", () => import("../../../../components/use-return-focus"));
vi.mock("./actions", () => ({ archiveAccountAction: () => {}, createAccountAction: () => {}, updateAccountAction: () => {} }));

const row = (code: string, over: Partial<AccountRow>): AccountRow => ({ id: code, code, name: `Account ${code}`, nameAr: null, type: "asset", systemKey: null, isPaymentAccount: false, archivedAt: null, balance: 0n, ...over });
const accounts = [
  row("4000", { type: "income", balance: -11500n, archivedAt: new Date("2026-01-01") }),
  row("1100", { nameAr: "الذمم المدينة", systemKey: "receivable", balance: 10000n }),
  row("1000", { balance: 1500n }),
];
const render = (canManage: boolean) => renderToStaticMarkup(createElement(AccountsView, { accounts, currency: "SAR", canManage })).replace(/\u00a0/g, " ");

it("orders by type, marks archived accounts and counts them in the total", () => {
  const html = render(true);
  expect(html.indexOf("Account 1000")).toBeLessThan(html.indexOf("Account 4000"));
  expect(html).toContain("SAR 115.00 credit");
  expect(html).toContain("Archived");
  expect(html).toMatch(/Total of all balances<\/span><span[^>]*>SAR 0\.00</);
});

it("sends only the changed names of an account", () => {
  const account = row("1000", { nameAr: "نقد" });
  const form = { code: "1000", name: "Account 1000", nameAr: "نقد" };
  expect(diffAccount(account, { ...form, name: "Cash" })).toEqual({ id: "1000", name: "Cash" });
  expect(diffAccount(account, { ...form, nameAr: "" })).toEqual({ id: "1000", nameAr: "" });
  expect(diffAccount(row("1000", {}), { ...form, nameAr: "" })).toEqual({ id: "1000" });
});

it("shows the Arabic name right to left", () => {
  expect(render(false)).toContain('<span dir="rtl" lang="ar">الذمم المدينة</span>');
});

it("offers archiving only for active accounts that postings do not need", () => {
  const html = render(true);
  expect(html).toContain('aria-label="Archive 1000 Account 1000"');
  expect(html).not.toContain("Archive 1100");
  expect(html).not.toContain("Archive 4000");
  expect(html).toContain('aria-label="Edit 1100 Account 1100"');
  expect(html).not.toContain("Edit 4000");
  expect(render(false)).not.toMatch(/aria-label="(Archive|Edit) |New account/);
});
