import { beforeAll, expect, it } from "vitest";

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
