import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { account, appDb, memberships, user, type Db } from "@orbit/db";
import { withTenant } from "@orbit/core";
import { setAppDb } from "@orbit/core/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAuth } from "./auth";
import type { Mail } from "./mailer";

process.loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));

let db: Db;
const sent: Mail[] = [];
let auth: ReturnType<typeof createAuth>;
// orgName is read by the signup hooks; Better Auth's inferred body type does not list it.
const signUp = (body: { name: string; email: string; password: string; orgName?: string }) =>
  auth.api.signUpEmail({ body: body as { name: string; email: string; password: string } });

beforeAll(() => {
  db = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(db);
  auth = createAuth(db, async (m) => void sent.push(m));
});

afterAll(async () => {
  setAppDb(undefined);
  await db.$client.end();
});

describe("email signup", () => {
  it("creates a verified-pending user with argon2id hash and an organization, and emails a verification link", async () => {
    await signUp({ name: "Bo", email: "  Bo@Example.com ", password: "correct horse battery", orgName: "Bo Co" });
    const [u] = await db.select().from(user).where(eq(user.email, "bo@example.com"));
    expect(u).toMatchObject({ emailVerified: false });
    const [a] = await db.select().from(account).where(eq(account.userId, u!.id));
    expect(a!.password).toMatch(/^\$argon2id\$/);
    const tenantIds = (await db.execute<{ tenant_id: string }>(`select tenant_id from user_memberships('${u!.id}')`)).rows;
    expect(tenantIds).toHaveLength(1);
    expect(await withTenant(tenantIds[0]!.tenant_id, (tx) => tx.select().from(memberships))).toHaveLength(1);
    expect(sent.at(-1)).toMatchObject({ to: "bo@example.com" });
    expect(sent.at(-1)!.text).toContain("/verify-email?token=");
  });

  it("rejects signup without an organization name before creating a user", async () => {
    await expect(signUp({ name: "Cy", email: "cy@x.com", password: "correct horse battery" })).rejects.toThrow();
    expect(await db.select().from(user).where(eq(user.email, "cy@x.com"))).toHaveLength(0);
  });

  it("treats Ana@X.com and ana@x.com as the same user: second signup creates nothing", async () => {
    await signUp({ name: "Ana", email: "Ana@X.com", password: "correct horse battery", orgName: "Ana Co" });
    const before = sent.length;
    const second = await signUp({ name: "Ana 2", email: "ana@x.com", password: "another password 1", orgName: "Ana Co 2" });
    // requireEmailVerification: Better Auth answers duplicates with a generic, session-less response (no account enumeration).
    expect(second.token).toBeNull();
    expect(await db.select().from(user).where(eq(user.email, "ana@x.com"))).toHaveLength(1);
    expect(sent.length).toBe(before);
  });

  it("fails signup with the original error and removes the user when organization creation fails", async () => {
    const failing = createAuth(db, async (m) => void sent.push(m), async () => {
      throw new Error("org creation exploded");
    });
    await expect(
      failing.api.signUpEmail({ body: { name: "Di", email: "di@x.com", password: "correct horse battery", orgName: "Di Co" } as { name: string; email: string; password: string } }),
    ).rejects.toThrow("org creation exploded");
    expect(await db.select().from(user).where(eq(user.email, "di@x.com"))).toHaveLength(0);
  });
});

describe("createAuth base URL", () => {
  it("throws in production when BETTER_AUTH_URL is unset", () => {
    const saved = { url: process.env.BETTER_AUTH_URL, env: process.env.NODE_ENV };
    delete process.env.BETTER_AUTH_URL;
    (process.env as Record<string, string>).NODE_ENV = "production";
    try {
      expect(() => createAuth(db)).toThrow("BETTER_AUTH_URL must be set in production");
    } finally {
      (process.env as Record<string, string>).NODE_ENV = saved.env!;
      if (saved.url !== undefined) process.env.BETTER_AUTH_URL = saved.url;
    }
  });
});
