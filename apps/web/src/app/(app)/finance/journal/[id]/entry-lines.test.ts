import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { EntryLines } from "./entry-lines";

vi.mock("@/components/finance/amounts", () => import("../../../../../components/finance/amounts"));
vi.mock("@/components/money", () => import("../../../../../components/money"));

it("shows debit and credit columns without signs", () => {
  const lines = [
    { id: "1", code: "1100", name: "Accounts receivable", nameAr: "الذمم المدينة", amount: 11500n },
    { id: "2", code: "4000", name: "Sales", nameAr: null, amount: -10000n },
    { id: "3", code: "2100", name: "VAT on sales", nameAr: null, amount: -1500n },
  ];
  const html = renderToStaticMarkup(createElement(EntryLines, { lines, currency: "SAR", total: 11500n })).replace(/\u00a0/g, " ");
  const text = html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
  expect(text).toContain("|Account|Debit|Credit|");
  expect(text).toContain("|Sales|—|SAR 100.00|");
  expect(text).not.toMatch(/-\s*(SAR|\d)/);
  expect(text).toMatch(/Total debit: SAR 115\.00\|Total credit: SAR 115\.00/);
});
