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
vi.mock("./actions", () => ({ archiveAccountAction: () => {}, createAccountAction: () => {}, setOpeningBalanceAction: () => {}, updateAccountAction: () => {} }));

const row = (code: string, over: Partial<AccountRow>): AccountRow => ({ id: code, code, name: `Account ${code}`, nameAr: null, type: "asset", systemKey: null, isPaymentAccount: false, archivedAt: null, balance: 0n, opening: null, ...over });
const accounts = [
  row("4000", { type: "income", balance: -11500n, archivedAt: new Date("2026-01-01") }),
  row("1100", { nameAr: "الذمم المدينة", systemKey: "receivable", balance: 10000n }),
  row("1000", { balance: 1500n }),
];
const render = (canManage: boolean, list = accounts, country = "SA") =>
  renderToStaticMarkup(createElement(AccountsView, { accounts: list, currency: "SAR", country, today: "2026-06-30", canManage })).replace(/\u00a0/g, " ");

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

it("offers the opening balance only where it is allowed, with edit rights", () => {
  const list = [
    row("1000", { balance: 500n, opening: { entryId: "e1", date: "2026-01-01", amount: 500n } }),
    row("1010", {}),
    row("1020", { archivedAt: new Date("2026-01-01") }),
    row("1100", { systemKey: "receivable" }),
    row("3900", { type: "equity", systemKey: "opening_balance", balance: -500n }),
  ];
  const html = render(true, list);
  expect(html).toContain('aria-label="Change opening balance of 1000 Account 1000"');
  expect(html).toContain('aria-label="Set opening balance of 1010 Account 1010"');
  expect(html.match(/aria-label="(Set|Change) opening/g)).toHaveLength(2);
  expect(render(false, list)).not.toContain("opening balance of");
});

it("starts with a hint for the first bank or cash account, until an account has a balance", () => {
  const tds = row("0900", { isPaymentAccount: true, systemKey: "tds_receivable" });
  const list = [tds, row("1000", { isPaymentAccount: true }), row("1010", { isPaymentAccount: true })];
  expect(render(true, list)).toMatch(/role="note"[^>]*print:hidden[\s\S]*Enter balance of Account 1000</);
  expect(render(false, list)).not.toContain('role="note"');
  expect(render(true, [...list, row("4000", { balance: 1n })])).not.toContain('role="note"');
  expect(render(true, [...list, row("2000", { opening: { entryId: "e1", date: "2026-01-01", amount: 1n } })])).not.toContain('role="note"');
});

it("shows Arabic names in Saudi books, and elsewhere only when there is one", () => {
  const list = [row("1000", {})];
  expect(render(true, list, "IN")).not.toContain("Arabic name");
  expect(render(true, list, "SA")).toContain("Arabic name");
  expect(render(true, accounts, "IN")).toContain("Arabic name");
});
