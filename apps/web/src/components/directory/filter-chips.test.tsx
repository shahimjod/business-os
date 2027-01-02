import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CustomFields } from "../custom-fields/values";
import { FilterChips } from "./filter-chips";

const view = { owner: "any", created: "any", archived: false } as const;
const def = { helpText: null, required: false, options: null };
const customFields: CustomFields = {
  defs: [
    { ...def, key: "tier", label: "Tier", type: "select", options: { options: [{ value: "gold", label: "Gold plan" }] } },
    { ...def, key: "vip", label: "VIP", type: "boolean" },
    { ...def, key: "fee", label: "Fee", type: "money" },
  ],
  currencies: { base: "INR", codes: ["INR"] },
  timeZone: "UTC",
};
const render = (over: Partial<Parameters<typeof FilterChips>[0]> = {}) =>
  renderToStaticMarkup(<FilterChips view={view} customFields={customFields} onChange={() => {}} {...over} />);

describe("FilterChips", () => {
  it("shows none without filters", () => {
    expect(render()).not.toContain("<button");
  });

  it("names every active filter in words, each with its own remove button", () => {
    const html = render({
      view: { owner: "me", created: "7d", industry: "Retail", archived: true, cf: ["tier:gold", "vip:false", "fee:INR:150050"], f: ["city:contains:a:b", "phone:empty"] },
      extra: [{ key: "company", text: "Company: Acme", removeLabel: "Remove company filter", onRemove: () => {} }],
    });
    for (const text of ["Owner: Me", "Created: Last 7 days", "Industry: Retail", "Tier: Gold plan", "VIP: No", "Fee: INR 1500.50", "City contains &quot;a:b&quot;", "Phone is empty", "Archived only"]) {
      expect(html).toContain(`>${text}</span>`);
      expect(html).toContain(`aria-label="Remove filter: ${text}"`);
    }
    expect(html).toContain('aria-label="Remove company filter"');
    expect(html.match(/<button/g)).toHaveLength(10);
  });
});
