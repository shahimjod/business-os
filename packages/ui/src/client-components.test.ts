import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

// Server pages import everything through index.ts. `next dev` runs every file it exports, `next build` drops the unused ones,
// so only `next dev` fails when a file creates a context without the directive.
it("a component file that creates a context is marked as a client component", () => {
  const dir = new URL("./components/", import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith(".tsx")).map((f) => ({ f, code: readFileSync(new URL(f, dir), "utf8") }));
  const withContext = files.filter(({ code }) => code.includes("createContext"));
  expect(withContext.length).toBeGreaterThan(0);
  expect(withContext.filter(({ code }) => !code.startsWith('"use client"')).map(({ f }) => f)).toEqual([]);
});
