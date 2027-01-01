import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FilterPanel } from "./filter-panel";

const view = { owner: "any", created: "any", archived: false } as const;
const render = (over: Partial<Parameters<typeof FilterPanel>[0]> = {}) =>
  renderToStaticMarkup(<FilterPanel view={view} ownerOptions={["any", "me", "team"]} onChange={() => {}} {...over} />);

describe("FilterPanel", () => {
  it("offers My team only when ownerOptions includes team", () => {
    expect(render()).toContain("My team");
    expect(render({ ownerOptions: ["any", "me"] })).not.toContain("My team");
  });
  it("shows the applied field conditions ticked, with their value, and locks the rest at the limit", () => {
    expect(render()).not.toContain("Filter by fields");
    const options = { fields: ["city", "region", "phone"], max: 2, maxLength: 100 };
    const html = render({ view: { ...view, f: ["city:contains:a:b", "region:empty"] }, fieldFilters: options });
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('value="a:b"');
    expect(html).toContain('aria-label="Condition for State / region"');
    expect(html).not.toContain('aria-label="Value for State / region"');
    expect(html).toContain("At most 2 conditions at a time.");
    expect(html.match(/type="checkbox" disabled=""/g)).toHaveLength(1);
  });
  it("omits Industry without an industries prop", () => {
    expect(render()).not.toContain("Industry");
    expect(render({ industries: ["Retail"] })).toContain("Industry");
  });
});
