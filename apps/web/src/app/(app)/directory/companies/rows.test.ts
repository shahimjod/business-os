import { describe, expect, it } from "vitest";
import { toRow } from "./rows";

describe("toRow", () => {
  it("serialises dates and derives archived", () => {
    const base = { id: "i", name: "Acme", domain: null, industry: null, ownerId: "u", createdAt: new Date("2026-01-02T03:04:05Z"), canChange: true };
    expect(toRow({ ...base, archivedAt: null })).toMatchObject({ createdAt: "2026-01-02T03:04:05.000Z", archived: false });
    expect(toRow({ ...base, archivedAt: new Date() }).archived).toBe(true);
  });
});
