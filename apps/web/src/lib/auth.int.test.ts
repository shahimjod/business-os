import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { account, appDb, invitations, memberships, roles, session, tenants, user, type Db } from "@orbit/db";
import { createOrganization, inviteMember, revokeInvitation } from "@orbit/module-org/service";
import { withTenant, type RequestContext } from "@orbit/core";
import { setAppDb } from "@orbit/core/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listDevices } from "./account";
import { createAuth } from "./auth";
import type { Mail } from "./mailer";
import { SHOWN_USER_HEADER } from "./shown-user";

process.loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));

let db: Db;
const sent: Mail[] = [];
let auth: ReturnType<typeof createAuth>;
// orgName and inviteToken are read by the signup hooks; Better Auth's inferred body type does not list them.
const signUp = (body: { name: string; email: string; password: string; orgName?: string; inviteToken?: unknown; timeZone?: unknown }) =>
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

  it("gives the organization the browser's time zone, and UTC for one that does not exist", async () => {
    for (const [name, timeZone, stored] of [["zone1", "Asia/Riyadh", "Asia/Riyadh"], ["zone2", "Mars/Base", "UTC"]] as const) {
      await signUp({ name, email: `${name}@x.com`, password: "correct horse battery", orgName: `${name} Co`, timeZone });
      const [org] = await db.select().from(tenants).where(eq(tenants.name, `${name} Co`));
      expect(org!.timeZone).toBe(stored);
    }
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

describe("signup from an invitation", () => {
  const org = async (host: string) => {
    await signUp({ name: host, email: `${host}@x.com`, password: PW, orgName: `${host} Co` });
    const [h] = await db.select().from(user).where(eq(user.email, `${host}@x.com`));
    const [{ tenant_id: tenantId }] = (await db.execute<{ tenant_id: string }>(`select tenant_id from user_memberships('${h!.id}')`)).rows as [{ tenant_id: string }];
    const ctx: RequestContext = { userId: h!.id, tenantId, grants: [{ permission: "*", scope: "all" }], teamUserIds: [], via: "ui" };
    const [member] = await withTenant(tenantId, (tx) => tx.select().from(roles).where(eq(roles.key, "member")));
    return { ctx, invite: async (email: string) => ({ ...(await inviteMember(ctx, { email, roleId: member!.id })), ctx }) };
  };
  const usersOf = (email: string) => db.select().from(user).where(eq(user.email, email));

  it("creates the user without an organization of their own, even if a name is sent along", async () => {
    const { invite } = await org("host1");
    const { token } = await invite("guest1@x.com");
    await signUp({ name: "Guest", email: " Guest1@X.com ", password: PW, inviteToken: token, orgName: "Sneaky Co" });
    const [u] = await usersOf("guest1@x.com");
    expect(u).toMatchObject({ emailVerified: false });
    expect((await db.execute(`select tenant_id from user_memberships('${u!.id}')`)).rows).toHaveLength(0);
    expect(sent.at(-1)).toMatchObject({ to: "guest1@x.com" });
  });

  it("refuses an invitation that is unknown, malformed, revoked, expired, used or for somebody else, and creates no user", async () => {
    const { ctx, invite } = await org("host2");
    const other = await invite("other@x.com");
    const revoked = await invite("guest2@x.com");
    await revokeInvitation(ctx, { invitationId: revoked.invitationId });
    // A newer invitation to the same address revokes the older one, so these two come from other organizations.
    const expired = await (await org("host3")).invite("guest2@x.com");
    const used = await (await org("host4")).invite("guest2@x.com");
    const set = (ctx: RequestContext, id: string, values: Partial<typeof invitations.$inferInsert>) =>
      withTenant(ctx.tenantId, (tx) => tx.update(invitations).set(values).where(eq(invitations.id, id)).returning({ id: invitations.id }));
    expect(await set(expired.ctx, expired.invitationId, { expiresAt: new Date(Date.now() - 1000) })).toHaveLength(1);
    expect(await set(used.ctx, used.invitationId, { acceptedAt: new Date() })).toHaveLength(1);
    for (const inviteToken of ["unknown", "", null, {}, "a\u0000b", other.token, revoked.token, expired.token, used.token]) {
      await expect(signUp({ name: "Guest", email: "guest2@x.com", password: PW, inviteToken, orgName: "Own Co" })).rejects.toThrow("Invalid invitation");
    }
    expect(await usersOf("guest2@x.com")).toHaveLength(0);
  });
});

const tokenFrom = (m: Mail | undefined, re: RegExp) => re.exec(m?.text ?? "")?.[1];
const PW = "correct horse battery";

describe("email verification on sign-in", () => {
  it("re-sends a fresh verification link when an unverified user signs in, and that link verifies", async () => {
    await signUp({ name: "Ed", email: "ed@x.com", password: PW, orgName: "Ed Co" });
    const before = sent.length;
    await expect(auth.api.signInEmail({ body: { email: "ed@x.com", password: PW } })).rejects.toMatchObject({
      body: { code: "EMAIL_NOT_VERIFIED" },
    });
    expect(sent.length).toBe(before + 1);
    const fresh = tokenFrom(sent.at(-1), /verify-email\?token=([^&\s]+)/);
    expect(fresh).toBeDefined();
    await auth.api.verifyEmail({ query: { token: fresh! } });
    const [u] = await db.select().from(user).where(eq(user.email, "ed@x.com"));
    expect(u!.emailVerified).toBe(true);
  });

  it("sends nothing on a wrong password", async () => {
    const before = sent.length;
    await signUp({ name: "Fi", email: "fi@x.com", password: PW, orgName: "Fi Co" });
    await expect(auth.api.signInEmail({ body: { email: "fi@x.com", password: "wrong password 12" } })).rejects.toMatchObject({
      body: { code: "INVALID_EMAIL_OR_PASSWORD" },
    });
    expect(sent.length).toBe(before + 1); // the signup mail only
  });
});

describe("password reset", () => {
  it("revokes every existing session of the user", async () => {
    await signUp({ name: "Gu", email: "gu@x.com", password: PW, orgName: "Gu Co" });
    const [u] = await db.update(user).set({ emailVerified: true }).where(eq(user.email, "gu@x.com")).returning();
    await auth.api.signInEmail({ body: { email: "gu@x.com", password: PW } });
    expect(await db.select().from(session).where(eq(session.userId, u!.id))).toHaveLength(1);

    await auth.api.requestPasswordReset({ body: { email: "gu@x.com", redirectTo: "/reset" } });
    const token = tokenFrom(sent.at(-1), /reset-password\/([^?\s]+)/);
    await auth.api.resetPassword({ body: { token: token!, newPassword: "a brand new password" } });
    expect(await db.select().from(session).where(eq(session.userId, u!.id))).toHaveLength(0);
  });
});

describe("my account", () => {
  /** A verified user who signed in on two devices; `headers` are the first device's. */
  async function twoDevices(name: string) {
    const email = `${name}@x.com`;
    await signUp({ name, email, password: PW, orgName: `${name} Co` });
    const [u] = await db.update(user).set({ emailVerified: true }).where(eq(user.email, email)).returning();
    const signIn = async (agent: string) => {
      const res = await auth.api.signInEmail({ body: { email, password: PW }, headers: new Headers({ "user-agent": agent }), asResponse: true });
      return new Headers({ cookie: res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; "), "user-agent": agent });
    };
    const headers = await signIn("First");
    await signIn("Second");
    return { userId: u!.id, email, headers };
  }

  it("changes the password only with the current one, ends the other sessions and keeps the organization shown", async () => {
    const { userId, email, headers } = await twoDevices("hal");
    const { tenantId } = await createOrganization({ userId, name: "Second Co" });
    await db.update(session).set({ activeTenantId: tenantId }).where(eq(session.userAgent, "First"));
    const change = (currentPassword: string) =>
      auth.api.changePassword({ headers, body: { currentPassword, newPassword: "a brand new password", revokeOtherSessions: true } });

    await expect(change("wrong password")).rejects.toMatchObject({ body: { code: "INVALID_PASSWORD" } });
    expect(await listDevices(userId)).toHaveLength(2);

    await change(PW);
    const left = await db.select().from(session).where(eq(session.userId, userId));
    expect(left).toHaveLength(1);
    expect(left[0]!.activeTenantId).toBe(tenantId);
    await expect(auth.api.signInEmail({ body: { email, password: PW } })).rejects.toThrow();
  });

  it("lists the own live sessions without their tokens, and signs the others out", async () => {
    const { userId, headers } = await twoDevices("ivy");
    await twoDevices("jon");
    await db.insert(session).values({ id: "ivy-old", token: "ivy-old", userId, expiresAt: new Date(0), userAgent: "Expired" });
    const devices = await listDevices(userId);
    expect(devices.map((d) => d.userAgent).sort()).toEqual(["First", "Second"]);
    expect(Object.keys(devices[0]!).sort()).toEqual(["createdAt", "id", "ipAddress", "userAgent"]);

    await auth.api.revokeOtherSessions({ headers });
    expect((await listDevices(userId)).map((d) => d.userAgent)).toEqual(["First"]);

    // Also when there are more than the library's page of 100.
    const expiresAt = new Date(Date.now() + 86_400_000);
    await db.insert(session).values(Array.from({ length: 120 }, (_, i) => ({ id: `ivy-${i}`, token: `ivy-${i}`, userId, expiresAt })));
    await auth.api.revokeOtherSessions({ headers });
    expect(await listDevices(userId)).toHaveLength(1);
  });

  it("refuses a change from a page that was opened for somebody else", async () => {
    const lea = await twoDevices("lea");
    const max = await twoDevices("max");
    const shownFor = (id: string) => new Headers([...max.headers, [SHOWN_USER_HEADER, id]]);
    const stale = { headers: shownFor(lea.userId) };
    const refused = { body: { code: "USER_SWITCHED" } };
    await expect(auth.api.updateUser({ ...stale, body: { name: "Lea" } })).rejects.toMatchObject(refused);
    await expect(
      auth.api.changePassword({ ...stale, body: { currentPassword: PW, newPassword: "a brand new password", revokeOtherSessions: true } }),
    ).rejects.toMatchObject(refused);
    await expect(auth.api.revokeOtherSessions(stale)).rejects.toMatchObject(refused);
    expect(await listDevices(max.userId)).toHaveLength(2);
    const nameOf = async (id: string) => (await db.select().from(user).where(eq(user.id, id)))[0]!.name;
    expect([await nameOf(lea.userId), await nameOf(max.userId)]).toEqual(["lea", "max"]);

    await auth.api.updateUser({ headers: shownFor(max.userId), body: { name: "Max M" } });
    expect(await nameOf(max.userId)).toBe("Max M");
  });

  it("changes the own name, trimmed; not to an empty or very long one", async () => {
    const { userId, headers } = await twoDevices("kim");
    const rename = (name: string) => auth.api.updateUser({ headers, body: { name } });
    await rename("  Kim Lee ");
    await expect(rename("   ")).rejects.toMatchObject({ body: { code: "INVALID_NAME" } });
    await expect(rename("x".repeat(101))).rejects.toMatchObject({ body: { code: "INVALID_NAME" } });
    // No page sets a picture, so nobody can store one of any size on the user.
    await expect(auth.api.updateUser({ headers, body: { image: "data:x" } })).rejects.toMatchObject({ body: { code: "IMAGE_NOT_ALLOWED" } });
    expect((await db.select().from(user).where(eq(user.id, userId)))[0]).toMatchObject({ name: "Kim Lee", image: null });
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
