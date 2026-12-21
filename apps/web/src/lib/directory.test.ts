import { beforeEach, describe, expect, it, vi } from "vitest";

const listMembers = vi.fn();
vi.mock("@orbit/module-org/service", () => ({ listMembers }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("./auth", () => ({ auth: { api: { getSession: async () => ({ user: { name: "Ada" } }) } } }));

const { loadMemberOptions } = await import("./directory");
const ctx = (permissions: string[]) => ({ userId: "u1", grants: permissions.map((permission) => ({ permission, scope: "all" })) }) as never;

describe("loadMemberOptions", () => {
  beforeEach(() => listMembers.mockReset());
  it("lists members when org.member.read is held", async () => {
    listMembers.mockResolvedValue([{ userId: "u2", name: "Bo" }]);
    expect(await loadMemberOptions(ctx(["org.member.read"]))).toEqual([{ id: "u2", name: "Bo" }]);
  });
  it("returns only the current user without org.member.read", async () => {
    expect(await loadMemberOptions(ctx([]))).toEqual([{ id: "u1", name: "Ada" }]);
    expect(listMembers).not.toHaveBeenCalled();
  });
});
