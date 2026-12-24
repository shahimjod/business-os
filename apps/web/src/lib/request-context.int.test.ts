import { fileURLToPath } from "node:url";
import { appDb, user, type Db } from "@orbit/db";
import { setAppDb } from "@orbit/core/testing";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { auth } from "./auth";
import { getRequestContext } from "./request-context";

let requestHeaders: Record<string, string> = {};
vi.mock("next/headers", () => ({ headers: async () => new Headers(requestHeaders) }));

process.loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));

let db: Db;

beforeAll(async () => {
  db = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(db);
  await db.insert(user).values({ id: "rc-user", name: "U", email: "rc-user@x.com" }).onConflictDoNothing();
  const { tenantId } = await createOrganization({ userId: "rc-user", name: "RC" });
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
