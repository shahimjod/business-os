import { expect, it } from "vitest";
import { setAppDb } from "../src/testing";

it("setAppDb throws outside NODE_ENV=test", () => {
  const prev = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    expect(() => setAppDb(undefined)).toThrow(/NODE_ENV=test/);
  } finally {
    process.env.NODE_ENV = prev;
  }
});
