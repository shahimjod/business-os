import { describe, expect, it } from "vitest";
import {
  normalizeEmail,
  normalizeDomain,
  normalizeWebsite,
  normalizePhone,
} from "./normalize";

describe("normalizeEmail", () => {
  it("trims whitespace and lowercases", () => {
    expect(normalizeEmail("  Ashik@Example.COM  ")).toBe("ashik@example.com");
  });

  it("accepts a plausible email", () => {
    expect(normalizeEmail("ada@example.com")).toBe("ada@example.com");
  });

  it("rejects missing or multiple @ symbols", () => {
    expect(normalizeEmail("ada.example.com")).toBeNull();
    expect(normalizeEmail("ada@@example.com")).toBeNull();
  });

  it("rejects an empty local part or domain", () => {
    expect(normalizeEmail("@example.com")).toBeNull();
    expect(normalizeEmail("ada@")).toBeNull();
  });

  it("requires a dotted domain", () => {
    expect(normalizeEmail("ada@localhost")).toBeNull();
  });

  it("rejects spaces", () => {
    expect(normalizeEmail("ada love@example.com")).toBeNull();
    expect(normalizeEmail("ada@example .com")).toBeNull();
  });

  it("rejects consecutive dots in the domain", () => {
    expect(normalizeEmail("a@b..com")).toBeNull();
  });

  it("rejects empty input", () => {
    expect(normalizeEmail("")).toBeNull();
    expect(normalizeEmail("   ")).toBeNull();
  });
});

describe("normalizeDomain", () => {
  it("lowercases and trims a domain", () => {
    expect(normalizeDomain("  EXAMPLE.COM  ")).toBe("example.com");
  });

  it("accepts a pasted URL and removes scheme and www", () => {
    expect(normalizeDomain("https://www.Example.com")).toBe("example.com");
  });

  it("removes path, query, port and trailing dot", () => {
    expect(normalizeDomain("https://www.example.com:8080/about?x=1")).toBe("example.com");
    expect(normalizeDomain("example.com.")).toBe("example.com");
  });

  it("rejects domains without a dot", () => {
    expect(normalizeDomain("localhost")).toBeNull();
  });

  it("rejects invalid domain labels", () => {
    expect(normalizeDomain("-example.com")).toBeNull();
    expect(normalizeDomain("example-.com")).toBeNull();
    expect(normalizeDomain("exa mple.com")).toBeNull();
    expect(normalizeDomain("example..com")).toBeNull();
  });

  it("rejects IP-like numeric-ending domains", () => {
    expect(normalizeDomain("192.168.1.1")).toBeNull();
    expect(normalizeDomain("1.2")).toBeNull();
  });

  it("normalizes internationalized domains to ASCII", () => {
    expect(normalizeDomain("münchen.de")).toBe("xn--mnchen-3ya.de");
    expect(normalizeDomain("MÜNCHEN.DE")).toBe("xn--mnchen-3ya.de");
  });

  it("rejects empty input", () => {
    expect(normalizeDomain("")).toBeNull();
    expect(normalizeDomain("   ")).toBeNull();
  });
});

describe("normalizeWebsite", () => {
  it("adds https and keeps the path", () => {
    expect(normalizeWebsite("example.com/about")).toBe("https://example.com/about");
  });

  it("removes query and fragment", () => {
    expect(normalizeWebsite("https://example.com/about?ref=1#team")).toBe(
      "https://example.com/about",
    );
  });

  it("trims whitespace and removes www", () => {
    expect(normalizeWebsite("  http://www.example.com  ")).toBe("https://example.com/");
  });

  it("returns null for an invalid domain", () => {
    expect(normalizeWebsite("not-a-domain")).toBeNull();
  });

  it("rejects non-HTTP and non-HTTPS schemes", () => {
    expect(normalizeWebsite("ftp://example.com")).toBeNull();
    expect(normalizeWebsite("javascript://example.com")).toBeNull();
    expect(normalizeWebsite("javascript:alert(1)")).toBeNull();
    expect(normalizeWebsite("data:text/html,test")).toBeNull();
  });

  it("rejects IP-like numeric-ending domains", () => {
    expect(normalizeWebsite("192.168.1.1")).toBeNull();
    expect(normalizeWebsite("1.2")).toBeNull();
  });

  it("normalizes trailing dots and removes ports", () => {
    expect(normalizeWebsite("https://example.com.:8080/about")).toBe(
      "https://example.com/about",
    );
  });
});

describe("normalizePhone", () => {
  it("removes common formatting characters", () => {
    expect(normalizePhone("+1 (234) 567-8901")).toBe("+12345678901");
  });

  it("preserves a leading plus", () => {
    expect(normalizePhone("+44.20.1234.5678")).toBe("+442012345678");
  });

  it("accepts a phone number without a plus", () => {
    expect(normalizePhone("123 456 7890")).toBe("1234567890");
  });

  it("rejects fewer than six digits", () => {
    expect(normalizePhone("12345")).toBeNull();
  });

  it("rejects more than fifteen digits", () => {
    expect(normalizePhone("1234567890123456")).toBeNull();
  });

  it("accepts the six-digit minimum and fifteen-digit maximum", () => {
    expect(normalizePhone("123456")).toBe("123456");
    expect(normalizePhone("123456789012345")).toBe("123456789012345");
  });

  it("accepts square brackets as formatting characters", () => {
    expect(normalizePhone("+1 [234] 567-8901")).toBe("+12345678901");
  });

  it("rejects plus signs outside the leading position", () => {
    expect(normalizePhone("12+34567")).toBeNull();
    expect(normalizePhone("++1234567")).toBeNull();
  });

  it("rejects letters and other unsupported characters", () => {
    expect(normalizePhone("12345abc678")).toBeNull();
  });

  it("rejects empty input", () => {
    expect(normalizePhone("")).toBeNull();
  });
});
