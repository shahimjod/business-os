import { describe, expect, it } from "vitest";
import {
  calculateStillOpen,
  readPayment,
  type PaymentInput,
} from "./payment-values";

const TODAY = "2026-12-31";

const defaultRules = {
  balanceDue: 16500n,
  currency: "USD",
  today: TODAY,
  allowWithheld: true,
};

function makeInput(overrides: Partial<PaymentInput> = {}): PaymentInput {
  return {
    date: TODAY,
    amount: "100.00",
    withheld: "",
    accountId: "bank-1",
    method: "bank_transfer",
    reference: "",
    ...overrides,
  };
}

describe("readPayment", () => {
  it("parses a payment of 100.00 on a balance of 165.00, leaving 65.00", () => {
    const result = readPayment(makeInput(), defaultRules);

    expect(result.ok).toBe(true);

    if (result.ok) {
      expect(result.values.amount).toBe(10000n);
      expect(result.values.withheld).toBe(0n);

      expect(
        calculateStillOpen(
          defaultRules.balanceDue,
          result.values.amount,
          result.values.withheld,
        ),
      ).toBe(6500n);
    }
  });

  it("refuses a payment above the remaining balance", () => {
    const result = readPayment(
      makeInput({ amount: "165.01" }),
      defaultRules,
    );

    expect(result.ok).toBe(false);

    if (!result.ok) {
      expect(result.errors.amount).toBeTruthy();
    }
  });

  it("accepts 116,000.00 received and 2,000.00 TDS on 118,000.00", () => {
    const result = readPayment(
      makeInput({
        amount: "116,000.00",
        withheld: "2,000.00",
      }),
      {
        ...defaultRules,
        balanceDue: 11800000n,
      },
    );

    expect(result.ok).toBe(true);

    if (result.ok) {
      expect(result.values.amount).toBe(11600000n);
      expect(result.values.withheld).toBe(200000n);

      expect(
        calculateStillOpen(
          11800000n,
          result.values.amount,
          result.values.withheld,
        ),
      ).toBe(0n);
    }
  });

  it("refuses when both received amount and TDS are zero", () => {
    const result = readPayment(
      makeInput({ amount: "", withheld: "" }),
      defaultRules,
    );

    expect(result.ok).toBe(false);
  });

  it("accepts a TDS-only payment when withholding is allowed", () => {
    const result = readPayment(
      makeInput({
        amount: "",
        withheld: "20.00",
        accountId: "",
      }),
      defaultRules,
    );

    expect(result.ok).toBe(true);

    if (result.ok) {
      expect(result.values.amount).toBe(0n);
      expect(result.values.withheld).toBe(2000n);
      expect(result.values.accountId).toBe("");
    }
  });

  it("refuses TDS when withholding is not allowed", () => {
    const result = readPayment(
      makeInput({ withheld: "20.00" }),
      {
        ...defaultRules,
        allowWithheld: false,
      },
    );

    expect(result.ok).toBe(false);

    if (!result.ok) {
      expect(result.errors.withheld).toBeTruthy();
    }
  });

  it("requires a date", () => {
    const result = readPayment(
      makeInput({ date: "" }),
      defaultRules,
    );

    expect(result.ok).toBe(false);

    if (!result.ok) {
      expect(result.errors.date).toBeTruthy();
    }
  });

  it("refuses a date after today", () => {
    const result = readPayment(
      makeInput({ date: "2027-01-01" }),
      defaultRules,
    );

    expect(result.ok).toBe(false);

    if (!result.ok) {
      expect(result.errors.date).toBeTruthy();
    }
  });

  it("requires an account when money is received", () => {
    const result = readPayment(
      makeInput({ accountId: "" }),
      defaultRules,
    );

    expect(result.ok).toBe(false);

    if (!result.ok) {
      expect(result.errors.accountId).toBeTruthy();
    }
  });

  it("rejects negative amounts", () => {
    const result = readPayment(
      makeInput({ amount: "-10.00" }),
      defaultRules,
    );

    expect(result.ok).toBe(false);

    if (!result.ok) {
      expect(result.errors.amount).toBeTruthy();
    }
  });

  it("rejects invalid TDS amounts", () => {
    const result = readPayment(
      makeInput({ withheld: "invalid" }),
      defaultRules,
    );

    expect(result.ok).toBe(false);

    if (!result.ok) {
      expect(result.errors.withheld).toBeTruthy();
    }
  });

  it("treats an empty reference as null", () => {
    const result = readPayment(makeInput(), defaultRules);

    expect(result.ok).toBe(true);

    if (result.ok) {
      expect(result.values.reference).toBeNull();
    }
  });

  it("trims the payment reference", () => {
    const result = readPayment(
      makeInput({ reference: "  UTR-123  " }),
      defaultRules,
    );

    expect(result.ok).toBe(true);

    if (result.ok) {
      expect(result.values.reference).toBe("UTR-123");
    }
  });

  it("leaves 16,000.00 open after 100,000.00 received and 2,000.00 TDS", () => {
    const result = readPayment(
      makeInput({
        amount: "100,000.00",
        withheld: "2,000.00",
      }),
      {
        ...defaultRules,
        balanceDue: 11800000n,
      },
    );

    expect(result.ok).toBe(true);

    if (result.ok) {
      expect(
        calculateStillOpen(
          11800000n,
          result.values.amount,
          result.values.withheld,
        ),
      ).toBe(1600000n);
    }
  });

  it("shows the combined balance-limit error on both amount and TDS", () => {
    const result = readPayment(
      makeInput({
        amount: "116,000.00",
        withheld: "3,000.00",
      }),
      {
        ...defaultRules,
        balanceDue: 11800000n,
      },
    );

    expect(result.ok).toBe(false);

    if (!result.ok) {
      expect(result.errors.amount).toBe(
        "Amount received and TDS cannot exceed the outstanding balance.",
      );
      expect(result.errors.withheld).toBe(
        "Amount received and TDS cannot exceed the outstanding balance.",
      );
    }
  });
});

describe("calculateStillOpen", () => {
  it("calculates the remaining balance including TDS", () => {
    expect(
      calculateStillOpen(11800000n, 10000000n, 200000n),
    ).toBe(1600000n);
  });

  it("returns null when amount and TDS exceed the balance", () => {
    expect(
      calculateStillOpen(11800000n, 11600000n, 300000n),
    ).toBeNull();
  });
});
