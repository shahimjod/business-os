import { describe, expect, it } from "vitest";
import { importCompaniesInput } from "../src/csv/contract";
import { validateRows } from "../src/csv/rows";
import { createCompanyInput, domainFromWebsite, updateCompanyInput } from "../src/schemas";

const website = (v: string) => createCompanyInput.safeParse({ name: "A", website: v });

describe("company website", () => {
  it.each([
    ["example.com", "https://example.com"],
    ["  www.example.com/path?q=1 ", "https://www.example.com/path?q=1"],
    ["example.com:8080", "https://example.com:8080"],
    ["münchen.de", "https://münchen.de"],
    ["example.भारत", "https://example.भारत"],
    ["example.বাংলা", "https://example.বাংলা"],
    ["example.இந்தியா", "https://example.இந்தியா"],
    ["example.ලංකා", "https://example.ලංකා"],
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
    "refuses %s as a bad address",
    (given) => {
      const r = website(given);
      expect(r.success).toBe(false);
      expect(r.error!.issues[0]).toMatchObject({ path: ["website"] });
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

describe("a very long international host", () => {
  // The URL parser slows down faster than linearly with the number of different non-ASCII characters in a host.
  const host = String.fromCodePoint(...Array.from({ length: 4000 }, (_, i) => 0x4e00 + i));

  it.each([`${host}.com`, `https://${host}.com`, `ftp://${host}.com`])("is refused before anything parses it", (value) => {
    const start = performance.now();
    expect(website(value).success).toBe(false);
    expect(performance.now() - start).toBeLessThan(50);
  });

  it("does not hold up an import chunk", () => {
    const rows = Array.from({ length: 78 }, () => ({ name: "A", website: `https://${host}.com` }));
    const start = performance.now();
    expect(importCompaniesInput.safeParse({ rows }).success).toBe(false);
    expect(performance.now() - start).toBeLessThan(500);
  });

  it("has no slow twin in the domain field", () => {
    const start = performance.now();
    for (const value of [`${host}.com`, `${".".repeat(1_000_000)}@`, `${":1".repeat(500_000)}x`]) {
      expect(createCompanyInput.safeParse({ name: "A", domain: value }).success).toBe(false);
    }
    expect(performance.now() - start).toBeLessThan(500);
  });
});

describe("the domain of a website", () => {
  it.each([
    ["https://www.acme.com/about?x=1", "acme.com"],
    ["http://shop.acme.co.in:8080", "shop.acme.co.in"],
    ["https://notgmail.com", "notgmail.com"],
    ["https://www.example.co.in/contact", "example.co.in"],
    ["https://example.co.uk", "example.co.uk"],
    ["https://live.acme.com", "live.acme.com"],
    ["https://www.zohocorp.in", "zohocorp.in"],
    ["https://münchen.de/rathaus", "xn--mnchen-3ya.de"],
  ])("of %s is %s", (site, domain) => {
    expect(domainFromWebsite(site)).toBe(domain);
  });

  it.each([null, undefined, "https://localhost", "https://10.0.0.12", "https://gmail.com", "https://www.yahoo.co.in", "https://facebook.com/acme", "https://in.linkedin.com/company/acme", "https://sites.google.com/view/acme", "https://acme.wordpress.com", "https://outlook.in", "https://live.in", "https://hotmail.co.uk", "https://zoho.in", "https://www.google.co.in/maps", "https://www.amazon.in/stores/acme", "https://www.amazon.co.uk", "https://www.tradeindia.com/acme", "https://exportersindia.com", "https://live.com", "https://gmx.net", "https://yandex.com.tr", "nope"])(
    "is not derived from %s",
    (site) => {
      expect(domainFromWebsite(site)).toBeUndefined();
    },
  );
});
