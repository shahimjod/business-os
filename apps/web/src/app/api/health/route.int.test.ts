import { beforeAll, expect, it, vi } from "vitest";

// No Next request scope in Vitest; connection() only marks the handler as dynamic.
vi.mock("next/server", async (importOriginal) => ({ ...(await importOriginal<typeof import("next/server")>()), connection: async () => {} }));

// The route reads DATABASE_URL_APP; point it at the test database.
beforeAll(() => {
  process.env.DATABASE_URL_APP = process.env.DATABASE_URL_TEST_APP;
});

it("GET /api/health answers 200 ok, uncached, when the database is reachable", async () => {
  const { GET } = await import("./route");
  const res = await GET();
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toBe("no-store");
  expect(await res.json()).toEqual({ status: "ok" });
});
