import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const csvDir = fileURLToPath(new URL("../src/csv", import.meta.url));
const FORBIDDEN = /from\s+["'](@orbit\/db|pg|@orbit\/core|\.\.\/(service|views|figures|timeline))["']/;

const csvFiles = () => readdirSync(csvDir).filter((file) => file.endsWith(".ts"));

describe("csv subpath is client-safe", () => {
  it("contains .ts files", () => {
    expect(csvFiles().length).toBeGreaterThan(0);
  });

  it("never imports server-only modules", () => {
    const files = csvFiles();
    expect(files.length).toBeGreaterThan(0);
    const offenders = files
      .map((file) => ({ file, source: readFileSync(join(csvDir, file), "utf8") }))
      .filter(({ source }) => FORBIDDEN.test(source))
      .map(({ file }) => file);
    expect(offenders).toEqual([]);
  });
});
