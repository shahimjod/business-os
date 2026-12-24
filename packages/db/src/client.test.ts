import { describe, expect, it } from "vitest";
import { appDb, ownerDb, workerDb } from "./client";

describe("db pools", () => {
  it("gives up after 10 s when no connection is free, instead of waiting forever", async () => {
    const url = "postgres://u:p@localhost:5432/unused"; // pg.Pool connects lazily
    for (const db of [ownerDb(url), appDb(url), appDb(url, { max: 2 }), workerDb(url)]) {
      expect(db.$client.options.connectionTimeoutMillis).toBe(10_000);
      await db.$client.end();
    }
  });
});
