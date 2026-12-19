import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { describe, expect, it } from "vitest";
import { assertProductionConfig, EXAMPLE_SECRET, loadWebEnv } from "./web-env";

describe("loadWebEnv", () => {
  it("loads only allow-listed keys, never owner/worker/superuser credentials", () => {
    const file = join(mkdtempSync(join(tmpdir(), "web-env-")), ".env");
    writeFileSync(
      file,
      [
        "DATABASE_URL_APP=postgres://app",
        "DATABASE_URL_OWNER=postgres://owner",
        "DATABASE_URL_WORKER=postgres://worker",
        "DATABASE_URL_TEST_OWNER=postgres://towner",
        "DATABASE_URL_TEST_WORKER=postgres://tworker",
        "DATABASE_URL_TEST_SUPERUSER=postgres://su",
        "BETTER_AUTH_SECRET=s",
        "SMTP_HOST=h",
      ].join("\n"),
    );
    const env: Record<string, string | undefined> = { SMTP_HOST: "preset" };
    loadWebEnv(file, env);
    expect(env).toEqual({ DATABASE_URL_APP: "postgres://app", BETTER_AUTH_SECRET: "s", SMTP_HOST: "preset" });
  });
});

describe("assertProductionConfig", () => {
  const good = { BETTER_AUTH_URL: "https://app.example.com", BETTER_AUTH_SECRET: "x".repeat(32) };

  it("accepts an https URL and a strong secret", () => {
    expect(() => assertProductionConfig(good)).not.toThrow();
  });

  it("rejects a missing or non-https BETTER_AUTH_URL", () => {
    expect(() => assertProductionConfig({ ...good, BETTER_AUTH_URL: undefined })).toThrow(/BETTER_AUTH_URL/);
    expect(() => assertProductionConfig({ ...good, BETTER_AUTH_URL: "http://app.example.com" })).toThrow(/https/);
  });

  it("rejects a missing, short or .env.example secret", () => {
    expect(() => assertProductionConfig({ ...good, BETTER_AUTH_SECRET: undefined })).toThrow(/BETTER_AUTH_SECRET/);
    expect(() => assertProductionConfig({ ...good, BETTER_AUTH_SECRET: "x".repeat(31) })).toThrow(/32/);
    expect(() => assertProductionConfig({ ...good, BETTER_AUTH_SECRET: EXAMPLE_SECRET })).toThrow(/\.env\.example/);
  });

  it("allows http and the example secret only for local prod e2e (E2E_PROD=1 on a loopback URL)", () => {
    const local = { BETTER_AUTH_URL: "http://localhost:3000", BETTER_AUTH_SECRET: EXAMPLE_SECRET };
    expect(() => assertProductionConfig({ ...local, E2E_PROD: "1" })).not.toThrow();
    expect(() => assertProductionConfig({ ...local, BETTER_AUTH_URL: "http://127.0.0.1:3000", E2E_PROD: "1" })).not.toThrow();
    expect(() => assertProductionConfig(local)).toThrow(/https/);
    expect(() => assertProductionConfig({ ...local, BETTER_AUTH_URL: "http://staging.example.com", E2E_PROD: "1" })).toThrow(/https/);
    expect(() => assertProductionConfig({ ...local, BETTER_AUTH_SECRET: "short", E2E_PROD: "1" })).toThrow(/32/);
  });

  it("EXAMPLE_SECRET matches .env.example", () => {
    const example = parseEnv(readFileSync(fileURLToPath(new URL("../../../../.env.example", import.meta.url)), "utf8"));
    expect(example.BETTER_AUTH_SECRET).toBe(EXAMPLE_SECRET);
  });
});

describe("TRUSTED_IP_HEADER", () => {
  it("is allow-listed for the web process", () => {
    const file = join(mkdtempSync(join(tmpdir(), "web-env-")), ".env");
    writeFileSync(file, "TRUSTED_IP_HEADER=cf-connecting-ip\n");
    const env: Record<string, string | undefined> = {};
    loadWebEnv(file, env);
    expect(env).toEqual({ TRUSTED_IP_HEADER: "cf-connecting-ip" });
  });
});
