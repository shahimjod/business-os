import { describe, expect, it } from "vitest";
import { nextBugId, parseBugInput, renderBug } from "./bug.ts";

const input = {
  title: "Viewer sees New company button",
  module: "directory",
  severity: "medium",
  classification: "confirmed",
  steps: ["Log in as viewer", "Open /directory/companies"],
  expected: "No create button",
  actual: "Button shown; Save returns 403",
  url: "http://localhost:3100/directory/companies?token=abc",
  consoleErrors: ["Failed password=hunter22"],
  failedRequests: ["POST /directory/companies 403"],
  journey: "apps/web/e2e/journeys/roles.journey.ts",
};

describe("nextBugId", () => {
  it("starts at BUG-001 and continues after the highest existing number", () => {
    expect(nextBugId([])).toBe("BUG-001");
    expect(nextBugId(["BUG-001.md", "BUG-007.md", "evidence", "README.md"])).toBe("BUG-008");
  });
});

describe("parseBugInput", () => {
  it("accepts a complete input", () => {
    expect(parseBugInput(input).severity).toBe("medium");
  });

  it("rejects an unknown severity or classification", () => {
    expect(() => parseBugInput({ ...input, severity: "huge" })).toThrow(/severity/);
    expect(() => parseBugInput({ ...input, classification: "maybe" })).toThrow(/classification/);
  });

  it("rejects missing steps", () => {
    expect(() => parseBugInput({ ...input, steps: [] })).toThrow(/steps/);
  });
});

describe("renderBug", () => {
  it("renders every section and redacts secrets", () => {
    const md = renderBug("BUG-003", parseBugInput(input), { secrets: ["hunter22"], evidence: ["BUG-003/screenshot.png"], date: "2026-12-21" });
    expect(md).toContain("# BUG-003: Viewer sees New company button");
    expect(md).toContain("| Severity | medium |");
    expect(md).toContain("1. Log in as viewer");
    expect(md).toContain("![evidence](evidence/BUG-003/screenshot.png)");
    expect(md).toContain("token=[redacted]");
    expect(md).not.toContain("hunter22");
  });
});
