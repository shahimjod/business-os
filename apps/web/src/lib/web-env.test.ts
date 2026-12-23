import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadWebEnv } from "./web-env";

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
