
import { describe, expect, it, vi } from "vitest";
import { billingErrors, type BillingInput } from "./billing-profile-values";

const validIndia: BillingInput = {
  taxNumber: "29ABCDE1234F1Z5",
  email: "customer@example.com",
  paymentTermsDays: "30",
  street: "Main Road",
  buildingNo: "12",
  district: "Dakshina Kannada",
  city: "Mangalore",
  postalCode: "575001",
  state: "KA",
  country: "IN",
};

const checkTaxNumber = vi.fn((): string | null => null);

describe("billingErrors", () => {
  it("accepts a complete Indian billing address", () => {
    expect(billingErrors(validIndia, checkTaxNumber)).toEqual({});
    expect(checkTaxNumber).toHaveBeenCalledWith("29ABCDE1234F1Z5", "KA");
  });

  it("requires a state for India", () => {
    expect(
      billingErrors({ ...validIndia, state: "" }, checkTaxNumber),
    ).toHaveProperty("state");
  });

  it("rejects an Indian PIN that is not six digits", () => {
    expect(
      billingErrors({ ...validIndia, postalCode: "57500" }, checkTaxNumber),
    ).toHaveProperty("postalCode");
  });

  it("does not require a state or check a tax number outside India", () => {
    const check = vi.fn((): string | null => "Invalid tax number");

    expect(
      billingErrors(
        { ...validIndia, country: "AE", state: "", taxNumber: "123" },
        check,
      ),
    ).toEqual({});

    expect(check).not.toHaveBeenCalled();
  });

  it("shows the supplied tax-number validation error", () => {
    const check = vi.fn((): string | null => "Invalid GSTIN");

    expect(billingErrors(validIndia, check)).toHaveProperty(
      "taxNumber",
      "Invalid GSTIN",
    );
  });

  it.each(["-1", "1.5", "366"])(
    "rejects payment terms of %s days",
    (paymentTermsDays) => {
      expect(
        billingErrors({ ...validIndia, paymentTermsDays }, checkTaxNumber),
      ).toHaveProperty("paymentTermsDays");
    },
  );

  it("allows blank payment terms and email", () => {
    expect(
      billingErrors(
        { ...validIndia, paymentTermsDays: "", email: "" },
        checkTaxNumber,
      ),
    ).toEqual({});
  });

  it("rejects an invalid email", () => {
    expect(
      billingErrors({ ...validIndia, email: "not-an-email" }, checkTaxNumber),
    ).toHaveProperty("email");
  });

  it("trims values before checking required fields", () => {
    expect(
      billingErrors(
        { ...validIndia, street: "   ", city: "  " },
        checkTaxNumber,
      ),
    ).toHaveProperty("street");
  });
});
