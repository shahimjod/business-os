
import { describe, expect, it } from "vitest";
import { GST_STATES, parseGstin } from "./gstin";

const VALID_GSTIN_1 = "27AAPFU0939F1ZV";
const VALID_GSTIN_2 = "29AAGCB7383J1Z4";
const CHARACTERS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

function characterValue(char: string): number {
  return CHARACTERS.indexOf(char);
}

function checkCharacter(first14: string): string {
  let sum = 0;

  for (let i = 0; i < 14; i++) {
    const product =
      characterValue(first14[i]!) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }

  return CHARACTERS[(36 - (sum % 36)) % 36]!;
}

describe("parseGstin", () => {
  it("accepts the first published sample", () => {
    expect(parseGstin(VALID_GSTIN_1)).toEqual({
      gstin: VALID_GSTIN_1,
      stateCode: "27",
    });
  });

  it("accepts the second published sample", () => {
    expect(parseGstin(VALID_GSTIN_2)).toEqual({
      gstin: VALID_GSTIN_2,
      stateCode: "29",
    });
  });

  it("normalizes lowercase and surrounding spaces", () => {
    expect(parseGstin(`  ${VALID_GSTIN_1.toLowerCase()}  `)).toEqual({
      gstin: VALID_GSTIN_1,
      stateCode: "27",
    });
  });

  it("rejects every single-character mutation", () => {
    for (let position = 0; position < VALID_GSTIN_1.length; position++) {
      for (const character of CHARACTERS) {
        if (character === VALID_GSTIN_1[position]) continue;

        const mutated =
          VALID_GSTIN_1.slice(0, position) +
          character +
          VALID_GSTIN_1.slice(position + 1);

        expect(parseGstin(mutated)).toBeNull();
      }
    }
  });

  it("does not require Z at position 14", () => {
    const first14 = VALID_GSTIN_1.slice(0, 13) + "Y";
    const gstin = first14 + checkCharacter(first14);

    expect(parseGstin(gstin)).toEqual({
      gstin,
      stateCode: "27",
    });
  });

  it.each([
    VALID_GSTIN_1.slice(0, 14),
    `${VALID_GSTIN_1}A`,
    "",
    "27AAPFU 0939F1ZV",
  ])("rejects invalid format: %s", (input) => {
    expect(parseGstin(input)).toBeNull();
  });

  it.each(["00", "25", "28", "39", "96"])(
    "rejects invalid state code %s",
    (stateCode) => {
      const first14 = stateCode + VALID_GSTIN_1.slice(2, 14);
      const gstin = first14 + checkCharacter(first14);

      expect(parseGstin(gstin)).toBeNull();
    },
  );
});

describe("GST_STATES", () => {
  it("contains no duplicate state codes", () => {
    const codes = GST_STATES.map((state) => state.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("contains all required state codes", () => {
    const expectedCodes = [
      ...Array.from({ length: 24 }, (_, i) =>
        String(i + 1).padStart(2, "0"),
      ),
      "26",
      "27",
      ...Array.from({ length: 10 }, (_, i) =>
        String(i + 29).padStart(2, "0"),
      ),
      "96",
      "97",
    ];

    expect(GST_STATES.map((state) => state.code).sort()).toEqual(
      expectedCodes.sort(),
    );
  });

  it("has a non-empty name for every state code", () => {
    for (const state of GST_STATES) {
      expect(state.name.trim()).not.toBe("");
    }
  });
});
