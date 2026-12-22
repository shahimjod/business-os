import { describe, expect, it } from "vitest";
import { redact } from "./redact.ts";

describe("redact", () => {
  it("removes the configured password wherever it appears", () => {
    expect(redact("typed s3cret-pass into field", { secrets: ["s3cret-pass"] })).toBe("typed [secret] into field");
  });

  it("removes password, token and secret values in JSON", () => {
    const out = redact('{"email":"demo-owner@orbit.local","password":"hunter22","token":"abc.def","clientSecret":"x"}');
    expect(out).not.toMatch(/hunter22|abc\.def|"x"/);
    expect(out).toContain("demo-owner@orbit.local");
  });

  it("removes cookie and authorization header values", () => {
    const out = redact("cookie: better-auth.session_token=abc123; other=1\nAuthorization: Bearer eyJhbGciOi.xx.yy");
    expect(out).not.toMatch(/abc123|eyJhbGciOi/);
  });

  it("removes prefixed secret and token pairs outside URLs", () => {
    const out = redact("client_secret=abc1 session_token=xyz2; access_token=tok3");
    expect(out).not.toMatch(/abc1|xyz2|tok3/);
  });

  it("removes token query parameters from URLs", () => {
    expect(redact("http://localhost:3100/verify-email?token=AbC123&next=/")).toBe("http://localhost:3100/verify-email?token=[redacted]&next=/");
  });

  it("masks real-looking emails but keeps test-domain ones", () => {
    const out = redact("from jane.doe@gmail.com to demo-admin@orbit.local and e2e-x@example.com");
    expect(out).toBe("from [email] to demo-admin@orbit.local and e2e-x@example.com");
  });
});
