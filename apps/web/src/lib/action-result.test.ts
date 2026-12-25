import { describe, expect, it } from "vitest";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@orbit/core";
import { done, runAction } from "./action-result";

const issue = (path: string, code: string, extra: Record<string, unknown> = {}) =>
  ({ code, path: [path], message: "x", input: undefined, ...extra }) as unknown as ValidationError["issues"][number];

describe("runAction", () => {
  it("passes data through", async () => {
    expect(await runAction(async () => 42)).toEqual({ ok: true, data: 42 });
  });

  it("maps a validation error to field errors (first issue per field)", async () => {
    const r = await runAction(async () => {
      throw new ValidationError([issue("email", "invalid_format", { format: "email" }), issue("name", "too_small", { minimum: 1 }), issue("name", "custom")]);
    });
    expect(r).toEqual({ ok: false, fieldErrors: { email: "Enter a valid email address.", name: "This field is required." } });
  });

  it("names the problem of a refused website, and only of the website field", async () => {
    const r = await runAction(async () => {
      throw new ValidationError([issue("website", "invalid_format", { format: "url" }), issue("customFields", "invalid_format", { format: "url" })]);
    });
    expect(r).toEqual({ ok: false, fieldErrors: { website: "Enter a web address such as example.com.", customFields: "Check this value." } });
  });

  it("names the problem of a website refused for another reason than its form", async () => {
    const r = await runAction(async () => {
      throw new ValidationError([issue("website", "custom")]);
    });
    expect(r).toEqual({ ok: false, fieldErrors: { website: "Enter a web address such as example.com." } });
  });

  it("maps conflicts to their catalog message", async () => {
    const r = await runAction(async () => {
      throw new ConflictError("last_owner");
    });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.toast).toMatch(/at least one owner/);
  });

  it("falls back for unknown conflict codes, forbidden and not found", async () => {
    const c = await runAction(async () => {
      throw new ConflictError("weird");
    });
    const f = await runAction(async () => {
      throw new ForbiddenError("org.member.invite");
    });
    const o = await runAction(async () => {
      throw new ForbiddenError("owner_only");
    });
    const n = await runAction(async () => {
      throw new NotFoundError("tax rate");
    });
    expect(c).toEqual({ ok: false, toast: "That change conflicts with the current data. Refresh and try again." });
    expect(f).toEqual({ ok: false, toast: "You do not have permission to do that." });
    expect(o).toEqual({ ok: false, toast: "Only an owner can do that." });
    expect(n).toEqual({ ok: false, toast: "That item no longer exists." });
  });

  it("rethrows anything else (e.g. redirects)", async () => {
    await expect(runAction(async () => {
      throw new Error("boom");
    })).rejects.toThrow("boom");
  });
});

describe("done", () => {
  it("drops success data and passes failures through", () => {
    expect(done({ ok: true, data: { id: "x" } })).toEqual({ ok: true, data: undefined });
    const fail = { ok: false as const, toast: "nope" };
    expect(done(fail)).toBe(fail);
  });

  it("maps invite_rate_limited to its catalog message", async () => {
    const r = await runAction(async () => {
      throw new ConflictError("invite_rate_limited");
    });
    expect(!r.ok && r.toast).toMatch(/too many invitations/i);
  });
});
