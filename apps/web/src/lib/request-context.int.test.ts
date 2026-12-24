import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { appDb, session, user, type Db } from "@orbit/db";
import { setAppDb } from "@orbit/core/testing";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "./auth";
import { getRequestContext } from "./request-context";

let requestHeaders: Record<string, string> = {};
vi.mock("next/headers", () => ({ headers: async () => new Headers(requestHeaders) }));

process.loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));

let db: Db;
let tenantId: string;

beforeAll(async () => {
  db = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(db);
  await db.insert(user).values({ id: "rc-user", name: "U", email: "rc-user@x.com" }).onConflictDoNothing();
  ({ tenantId } = await createOrganization({ userId: "rc-user", name: "RC" }));
  vi.spyOn(auth.api, "getSession").mockResolvedValue({ user: { id: "rc-user" }, session: { id: "rc-session", activeTenantId: tenantId } } as never);
});

afterAll(async () => {
  setAppDb(undefined);
  await db.$client.end();
});

describe("request context client IP (audit log)", () => {
  it("comes from the same trusted header as auth, never from X-Forwarded-For", async () => {
    const [header] = auth.options.advanced.ipAddress.ipAddressHeaders;
    requestHeaders = { "x-forwarded-for": "198.51.100.1", [header!]: "203.0.113.7" };
    expect((await getRequestContext()).ip).toBe("203.0.113.7");
    requestHeaders = { [header!]: "198.51.100.1, 203.0.113.7" };
    expect((await getRequestContext()).ip).toBeUndefined();
    requestHeaders = { "x-forwarded-for": "198.51.100.1" };
    expect((await getRequestContext()).ip).toBeUndefined();
  });
});

describe("request context active organization", () => {
  const signedIn = (userId: string, activeTenantId: string | null) =>
    vi.spyOn(auth.api, "getSession").mockResolvedValue({ user: { id: userId }, session: { id: "rc-session", activeTenantId } } as never);
  const stored = async () => (await db.select().from(session).where(eq(session.id, "rc-session")))[0]!.activeTenantId;
  const NOT_A_MEMBER = "00000000-0000-7000-8000-000000000000";

  beforeEach(async () => {
    await db.delete(session).where(eq(session.id, "rc-session"));
    await db.insert(session).values({ id: "rc-session", userId: "rc-user", token: "rc-token", expiresAt: new Date(Date.now() + 60_000) });
  });

  it("refuses the request and moves the session when the stored organization is no longer valid", async () => {
    signedIn("rc-user", NOT_A_MEMBER);
    await expect(getRequestContext()).rejects.toMatchObject({ digest: expect.stringContaining(";/no-organization;") });
    expect(await stored()).toBe(tenantId);
  });

  it("picks an organization for a fresh sign-in", async () => {
    signedIn("rc-user", null);
    expect((await getRequestContext()).tenantId).toBe(tenantId);
    expect(await stored()).toBe(tenantId);
  });

  it("sends a user without any organization to the no-organization page", async () => {
    signedIn("rc-nobody", NOT_A_MEMBER);
    await expect(getRequestContext()).rejects.toMatchObject({ digest: expect.stringContaining(";/no-organization;") });
    expect(await stored()).toBeNull();
  });
});
