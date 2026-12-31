import { expect, it, vi } from "vitest";
import { credit, debit, withSide } from "./amounts";

vi.mock("@/components/money", () => import("../money"));

const plain = (s: string | null) => s?.replace(/\s/g, " ") ?? null;

it("splits a signed amount into debit and credit, never with a sign", () => {
  expect([debit(11500n, "SAR"), credit(11500n, "SAR")].map(plain)).toEqual(["SAR 115.00", null]);
  expect([debit(-11500n, "SAR"), credit(-11500n, "SAR")].map(plain)).toEqual([null, "SAR 115.00"]);
});

it("names the side of a balance", () => {
  expect(plain(withSide(1n, "SAR"))).toBe("SAR 0.01 debit");
  expect(plain(withSide(-1005n, "KWD"))).toBe("KWD 1.005 credit");
  expect(plain(withSide(0n, "SAR"))).toBe("SAR 0.00");
});
