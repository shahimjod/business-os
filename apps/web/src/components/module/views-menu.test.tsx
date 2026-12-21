import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { remember, restoreLastView, SaveViewForm, storageKey, viewsMenuModel, type KeyValueStore } from "./views-menu";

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
  it("gives every entry a unique id and checks only one of two same-named views", () => {
    const twins = [{ id: "a", name: "Same", shared: false, mine: true, query: "q=1" }, { id: "b", name: "Same", shared: true, mine: false, query: "q=2" }];
    const m = viewsMenuModel({ builtIns, views: twins, currentQuery: "q=2" });
    const ids = m.entries.flatMap((e) => (e.kind === "divider" ? [] : [e.id]));
    expect(new Set(ids).size).toBe(ids.length);
    expect(m.activeId).toBe("v:b");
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

describe("restoreLastView and remember", () => {
  const key = storageKey("t1.u1", "companies");
  const store = (data: Record<string, string>): KeyValueStore => ({
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => void (data[k] = v),
    removeItem: (k) => void delete data[k],
  });
  const blocked: KeyValueStore = {
    getItem: () => { throw new Error("blocked"); },
    setItem: () => { throw new Error("blocked"); },
    removeItem: () => { throw new Error("blocked"); },
  };

  it("keys storage by tenant, user and module", () => {
    expect(key).toBe("orbit.view.t1.u1.companies");
  });
  it("replaces the URL with the stored query when the list URL is empty", () => {
    const calls: string[] = [];
    restoreLastView(store({ [key]: "owner=me" }), key, "", (q) => calls.push(q));
    expect(calls).toEqual(["owner=me"]);
  });
  it("does nothing when the URL already has a query or nothing is stored", () => {
    const calls: string[] = [];
    restoreLastView(store({ [key]: "owner=me" }), key, "sort=created", (q) => calls.push(q));
    restoreLastView(store({}), key, "", (q) => calls.push(q));
    expect(calls).toEqual([]);
  });
  it("does not crash when storage is blocked or missing", () => {
    const calls: string[] = [];
    expect(() => restoreLastView(blocked, key, "", (q) => calls.push(q))).not.toThrow();
    expect(() => restoreLastView(undefined, key, "", (q) => calls.push(q))).not.toThrow();
    expect(() => remember(blocked, key, "owner=me")).not.toThrow();
    expect(() => remember(blocked, key, "")).not.toThrow();
    expect(calls).toEqual([]);
  });
  it("remember stores a query and clears on empty", () => {
    const data: Record<string, string> = {};
    remember(store(data), key, "owner=me");
    expect(data[key]).toBe("owner=me");
    remember(store(data), key, "");
    expect(data[key]).toBeUndefined();
  });
});
