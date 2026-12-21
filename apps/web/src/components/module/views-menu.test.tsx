import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SaveViewForm, viewsMenuModel } from "./views-menu";

const builtIns = [
  { label: "All companies", query: "" },
  { label: "My companies", query: "owner=me" },
  { label: "Archived", query: "archived=true" },
];
const views = [
  { id: "2", name: "Zed", shared: false, mine: true, query: "sort=created" },
  { id: "1", name: "Alpha", shared: true, mine: false, query: "industry=Retail" },
];

describe("viewsMenuModel", () => {
  it("lists built-ins, a divider, then saved views by name", () => {
    const m = viewsMenuModel({ builtIns, views, currentQuery: "" });
    expect(m.entries.map((e) => (e.kind === "divider" ? "---" : e.label))).toEqual(["All companies", "My companies", "Archived", "---", "Alpha", "Zed"]);
  });
  it("marks the entry matching the current query", () => {
    expect(viewsMenuModel({ builtIns, views, currentQuery: "owner=me" }).active).toBe("My companies");
    expect(viewsMenuModel({ builtIns, views, currentQuery: "industry=Retail" }).active).toBe("Alpha");
    expect(viewsMenuModel({ builtIns, views, currentQuery: "q=x" }).active).toBeNull();
  });
  it("has no divider without saved views", () => {
    expect(viewsMenuModel({ builtIns, views: [], currentQuery: "" }).entries.some((e) => e.kind === "divider")).toBe(false);
  });
});

describe("SaveViewForm", () => {
  const render = (canShare: boolean) => renderToStaticMarkup(<SaveViewForm canShare={canShare} onSubmit={() => {}} />);
  it("hides the Share toggle without canShare", () => {
    expect(render(false)).not.toContain("Share with everyone");
    expect(render(true)).toContain("Share with everyone");
  });
});
