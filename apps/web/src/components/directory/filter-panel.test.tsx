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
  it("omits Industry without an industries prop", () => {
    expect(render()).not.toContain("Industry");
    expect(render({ industries: ["Retail"] })).toContain("Industry");
  });
});
