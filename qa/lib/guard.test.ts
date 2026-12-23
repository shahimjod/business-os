import { describe, expect, it } from "vitest";
import { assertSafeTarget, qaAccounts } from "./guard.ts";

describe("assertSafeTarget", () => {
  it("allows local hosts", () => {
    for (const u of ["http://localhost:3100", "http://127.0.0.1:3100", "http://[::1]:3100", "http://orbit.localhost:3100"]) {
      expect(() => assertSafeTarget(u, {})).not.toThrow();
    }
  });

  it("refuses NODE_ENV=production even on localhost", () => {
    expect(() => assertSafeTarget("http://localhost:3100", { NODE_ENV: "production" })).toThrow(/production/);
  });

  it("refuses a remote host that is not allow-listed", () => {
    expect(() => assertSafeTarget("https://staging.example.com", {})).toThrow(/not allowed/);
  });

  it("allows an allow-listed host only when its first label marks a test environment", () => {
    const env = { QA_ALLOWED_HOSTS: "staging.example.com, app.example.com" };
    expect(() => assertSafeTarget("https://staging.example.com", env)).not.toThrow();
    expect(() => assertSafeTarget("https://app.example.com", env)).toThrow(/test environment/);
  });

  it("refuses a lookalike host that only contains a test word deeper in the name", () => {
    const env = { QA_ALLOWED_HOSTS: "app.staging.example.com" };
    expect(() => assertSafeTarget("https://app.staging.example.com", env)).toThrow(/test environment/);
  });

  it("refuses non-http URLs and garbage", () => {
    expect(() => assertSafeTarget("file:///etc/passwd", {})).toThrow();
    expect(() => assertSafeTarget("not a url", {})).toThrow(/parse/);
  });
});

describe("qaAccounts", () => {
  it("takes the password from QA_PASSWORD, else DEMO_PASSWORD", () => {
    expect(qaAccounts({ QA_PASSWORD: "a-qa-password", DEMO_PASSWORD: "other" }).password).toBe("a-qa-password");
    expect(qaAccounts({ DEMO_PASSWORD: "demo-password" }).password).toBe("demo-password");
  });

  it("throws when no password is configured", () => {
    expect(() => qaAccounts({})).toThrow(/QA_PASSWORD or DEMO_PASSWORD/);
  });

  it("defaults to the demo seed accounts and allows per-role overrides", () => {
    const a = qaAccounts({ DEMO_PASSWORD: "demo-password", QA_EMAIL_VIEWER: "viewer@staging.test" });
    expect(a.emails.owner).toBe("demo-owner@orbit.local");
    expect(a.emails.viewer).toBe("viewer@staging.test");
  });
});
