import { fileURLToPath } from "node:url";
import { like } from "drizzle-orm";
import { appDb, rateLimit, type Db } from "@orbit/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAuth } from "./auth";

process.loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));

// Two pools + two auth instances on the same DB stand in for two web processes.
let dbA: Db;
let dbB: Db;
let a: ReturnType<typeof createAuth>;
let b: ReturnType<typeof createAuth>;
const noMail = async () => {};

beforeAll(async () => {
  dbA = appDb(process.env.DATABASE_URL_TEST_APP);
  dbB = appDb(process.env.DATABASE_URL_TEST_APP);
  // Better Auth enables rate limiting only in production by default; force it on here.
  a = createAuth(dbA, noMail, undefined, { rateLimit: true });
  b = createAuth(dbB, noMail, undefined, { rateLimit: true });
  // Re-runs inside the 10 s window must not start with an already-full bucket.
  await dbA.delete(rateLimit).where(like(rateLimit.key, "203.0.113.%"));
});

afterAll(async () => {
  await dbA.$client.end();
  await dbB.$client.end();
});

// /sign-in/* is limited to 3 requests per 10 s per client IP + path.
const signIn = (auth: ReturnType<typeof createAuth>, headers: Record<string, string>) =>
  auth.handler(
    new Request(`${process.env.BETTER_AUTH_URL ?? "http://localhost:3000"}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify({ email: "nobody@x.com", password: "wrong password 123" }),
    }),
  );

describe("auth rate limit", () => {
  it("is shared across instances through the database", async () => {
    const ip = { "x-real-ip": "203.0.113.10" };
    const statuses = [];
    for (const inst of [a, b, a, b]) statuses.push((await signIn(inst, ip)).status);
    expect(statuses.slice(0, 3)).not.toContain(429);
    expect(statuses[3]).toBe(429);
    expect(await dbA.select().from(rateLimit).where(like(rateLimit.key, "203.0.113.10|%"))).toHaveLength(1);
  });

  it("ignores a spoofed X-Forwarded-For: the bucket follows the trusted x-real-ip only", async () => {
    const statuses = [];
    for (let i = 0; i < 4; i++) {
      statuses.push((await signIn(a, { "x-real-ip": "203.0.113.20", "x-forwarded-for": `198.51.100.${i}` })).status);
    }
    expect(statuses[3]).toBe(429);
  });

  it("keeps separate buckets per trusted client IP", async () => {
    for (let i = 0; i < 4; i++) await signIn(a, { "x-real-ip": "203.0.113.30" });
    expect((await signIn(b, { "x-real-ip": "203.0.113.31" })).status).not.toBe(429);
  });
});
