import { expect, it, vi } from "vitest";
import type { AccountRow } from "./accounts-view";
import { signedAmount, typedAmount } from "./opening-form";

vi.mock("@/components/money", () => import("../../../../components/money"));

const account = (type: AccountRow["type"]) => ({ type }) as AccountRow;

it("gives the amount the sign of the ledger, for every type of account", () => {
  for (const type of ["asset", "expense"] as const) {
    expect(signedAmount(account(type), "1,500.25", "normal", "INR")).toEqual({ amount: 150025n });
    expect(signedAmount(account(type), "1500.25", "opposite", "INR")).toEqual({ amount: -150025n });
  }
  for (const type of ["liability", "equity", "income"] as const) {
    expect(signedAmount(account(type), "10", "normal", "INR")).toEqual({ amount: -1000n });
    expect(signedAmount(account(type), "10", "opposite", "INR")).toEqual({ amount: 1000n });
  }
});

it("respects the decimals of the currency", () => {
  expect(signedAmount(account("asset"), "1500", "normal", "JPY")).toEqual({ amount: 1500n });
  expect(signedAmount(account("asset"), "1500.5", "normal", "JPY")).toHaveProperty("error");
  expect(signedAmount(account("asset"), "1.234", "normal", "KWD")).toEqual({ amount: 1234n });
  expect(signedAmount(account("asset"), "1.234", "normal", "INR")).toHaveProperty("error");
});

it("refuses an empty or negative amount and takes 0", () => {
  expect(signedAmount(account("asset"), " ", "normal", "INR")).toEqual({ error: "This field is required." });
  expect(signedAmount(account("asset"), "-5", "normal", "INR")).toHaveProperty("error");
  for (const side of ["normal", "opposite"] as const) expect(signedAmount(account("asset"), "0", side, "INR")).toEqual({ amount: 0n });
});

it("shows a saved amount as it was typed", () => {
  for (const [type, currency] of [["asset", "INR"], ["liability", "KWD"], ["income", "JPY"]] as const) {
    for (const amount of [1234567n, -1234567n]) {
      const { text, side } = typedAmount(account(type), amount, currency);
      expect(text).not.toContain("-");
      expect(signedAmount(account(type), text, side, currency)).toEqual({ amount });
    }
  }
});
