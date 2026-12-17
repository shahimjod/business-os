import type { RequestContext } from "@orbit/core";
import { beforeEach, describe, expect, it, vi } from "vitest";

const ctx: { current: RequestContext } = { current: { userId: "u", tenantId: "t", grants: [], teamUserIds: [], via: "ui" } };
vi.mock("./request-context", () => ({ getRequestContext: async () => ctx.current }));

const { guardPage } = await import("./settings-guard");

describe("guardPage", () => {
  beforeEach(() => {
    process.env.__NEXT_EXPERIMENTAL_AUTH_INTERRUPTS = "true"; // what experimental.authInterrupts sets
  });

  it("throws Next's 403 interrupt when the permission is missing", async () => {
    ctx.current = { ...ctx.current, grants: [{ permission: "org.settings.read", scope: "all" }] };
    await expect(guardPage("org.member.read")).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;403" });
  });

  it("returns the context and a can() helper when allowed", async () => {
    ctx.current = { ...ctx.current, grants: [{ permission: "org.member.read", scope: "all" }] };
    const g = await guardPage("org.member.read");
    expect(g.ctx).toBe(ctx.current);
    expect(g.can("org.member.read")).toBe(true);
    expect(g.can("org.member.invite")).toBe(false);
  });
});
