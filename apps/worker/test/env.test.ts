import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadWorkerEnv } from "../src/env";

describe("loadWorkerEnv", () => {
  it("loads only the worker DB URL, never owner/app credentials or auth secrets", () => {
    const file = join(mkdtempSync(join(tmpdir(), "worker-env-")), ".env");
    writeFileSync(
      file,
      [
        "DATABASE_URL_WORKER=postgres://worker",
        "DATABASE_URL_OWNER=postgres://owner",
        "DATABASE_URL_APP=postgres://app",
        "BETTER_AUTH_SECRET=s",
        "SMTP_PASSWORD=p",
      ].join("\n"),
    );
    const env: Record<string, string | undefined> = {};
    loadWorkerEnv(file, env);
    expect(env).toEqual({ DATABASE_URL_WORKER: "postgres://worker" });
  });

  it("keeps values already in the environment and tolerates a missing file (Docker)", () => {
    const file = join(mkdtempSync(join(tmpdir(), "worker-env-")), ".env");
    writeFileSync(file, "DATABASE_URL_WORKER=postgres://file\n");
    const env: Record<string, string | undefined> = { DATABASE_URL_WORKER: "postgres://container" };
    loadWorkerEnv(file, env);
    loadWorkerEnv(join(tmpdir(), "does-not-exist", ".env"), env);
    expect(env).toEqual({ DATABASE_URL_WORKER: "postgres://container" });
  });
});
