import { describe, expect, it } from "vitest";
import { validateRows } from "../src/csv/rows";
import { createCompanyInput, updateCompanyInput } from "../src/schemas";

const website = (v: string) => createCompanyInput.safeParse({ name: "A", website: v });

describe("company website", () => {
  it.each([
    ["example.com", "https://example.com"],
    ["  www.example.com/path?q=1 ", "https://www.example.com/path?q=1"],
    ["example.com:8080", "https://example.com:8080"],
    ["münchen.de", "https://münchen.de"],
    ["xn--mnchen-3ya.de", "https://xn--mnchen-3ya.de"],
    ["example.xn--p1ai/x", "https://example.xn--p1ai/x"],
    ["пример.рф", "https://пример.рф"],
    ["example.com.", "https://example.com."],
    ["http://example.com", "http://example.com"],
    ["https://example.com", "https://example.com"],
  ])("stores %s as %s", (given, stored) => {
    expect(website(given).data?.website).toBe(stored);
  });

  it.each(["javascript:alert(1)", "data:text/html,x", "mailto:a@example.com", "file:///etc/passwd", "nope", "a@example.com", "//example.com", "my site.com", "N.A.", "n.a", "1.5", "a.com,b.com", "a,b.com", "...", ".example.com"])(
    "refuses %s as a bad url",
    (given) => {
      const r = website(given);
      expect(r.success).toBe(false);
      expect(r.error!.issues[0]).toMatchObject({ code: "invalid_format", format: "url", path: ["website"] });
    },
  );

  it.each(["https://user:pass@example.com", "http://user@example.com", "https://:pass@example.com", "example.com:pw@evil.com"])("refuses %s, which holds credentials", (given) => {
    expect(website(given).success).toBe(false);
  });

  it("applies to update and import too", () => {
    expect(updateCompanyInput.parse({ id: "00000000-0000-4000-8000-000000000000", website: "example.com" }).website).toBe("https://example.com");
    expect(validateRows("companies", [{ row: 2, values: { name: "A", website: "www.example.com" } }]).valid[0]).toMatchObject({
      website: "https://www.example.com",
    });
  });
});

describe("a crafted website", () => {
  it("is refused quickly, however long", () => {
    const value = `${".".repeat(1_000_000)}@`;
    const start = performance.now();
    expect(website(value).success).toBe(false);
    expect(performance.now() - start).toBeLessThan(500);
  });
});
