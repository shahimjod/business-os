import { describe, expect, it, vi } from "vitest";
import type { Grant } from "@orbit/core";

const grants: { current: Grant[] } = { current: [] };
vi.mock("@/lib/settings-guard", () => import("../../lib/settings-guard"));
vi.mock("../../lib/request-context", () => ({ getRequestContext: async () => ({ tenantId: "t", userId: "u", grants: grants.current, teamUserIds: [], via: "ui" }) }));
vi.mock("next/navigation", () => ({ forbidden: () => { throw new Error("403"); } }));

const { guardFinance } = await import("./guard");
const grant = (permission: string, scope: Grant["scope"]) => ({ permission, scope }) as Grant;

describe("guardFinance", () => {
  it.each([["no grant", []], ["scope own", [grant("finance.books.view", "own")]], ["scope team", [grant("finance.*", "team")]]])("refuses %s", async (_label, held) => {
    grants.current = held;
    await expect(guardFinance()).rejects.toThrow("403");
  });
  it("counts only grants with scope all", async () => {
    grants.current = [grant("finance.books.view", "all"), grant("finance.books.manage", "team")];
    const { can } = await guardFinance();
    expect([can("finance.books.view"), can("finance.books.manage")]).toEqual([true, false]);
  });
});
