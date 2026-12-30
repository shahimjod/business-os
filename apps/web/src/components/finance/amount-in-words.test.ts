
import { describe, expect, it } from "vitest";
import { amountInWordsInr } from "./amount-in-words";

describe("amountInWordsInr", () => {
  it.each([
    [0n, "Rupees Zero Only"],
    [50n, "Rupees Zero and Paise Fifty Only"],
    [100n, "Rupees One Only"],
    [1999n, "Rupees Nineteen and Paise Ninety-Nine Only"],
    [
      1000100n,
      "Rupees Ten Thousand One Only",
    ],
    [
      12345678n,
      "Rupees One Lakh Twenty-Three Thousand Four Hundred Fifty-Six and Paise Seventy-Eight Only",
    ],
    [1000000000n, "Rupees One Crore Only"],
    [
      12300000000n,
      "Rupees Twelve Crore Thirty Lakh Only",
    ],
    [
      123000000000n,
      "Rupees One Hundred Twenty-Three Crore Only",
    ],
  ])("converts %s paise correctly", (paise, expected) => {
    expect(amountInWordsInr(paise)).toBe(expected);
  });

  it.each([
    [10, "Ten"],
    [11, "Eleven"],
    [12, "Twelve"],
    [13, "Thirteen"],
    [14, "Fourteen"],
    [15, "Fifteen"],
    [16, "Sixteen"],
    [17, "Seventeen"],
    [18, "Eighteen"],
    [19, "Nineteen"],
    [20, "Twenty"],
    [99, "Ninety-Nine"],
    [100, "One Hundred"],
    [999, "Nine Hundred Ninety-Nine"],
    [1000, "One Thousand"],
    [99999, "Ninety-Nine Thousand Nine Hundred Ninety-Nine"],
    [100000, "One Lakh"],
  ])("converts %s rupees correctly", (rupees, expected) => {
    expect(amountInWordsInr(BigInt(rupees) * 100n)).toBe(
      `Rupees ${expected} Only`,
    );
  });

  it("supports amounts larger than Number.MAX_SAFE_INTEGER without losing digits", () => {
    expect(amountInWordsInr(9007199254740994n)).toBe(
      "Rupees Ninety Lakh Seven Thousand One Hundred Ninety-Nine Crore Twenty-Five Lakh Forty-Seven Thousand Four Hundred Nine and Paise Ninety-Four Only",
    );
  });

  it("throws RangeError for negative amounts", () => {
    expect(() => amountInWordsInr(-1n)).toThrow(RangeError);
  });
});
