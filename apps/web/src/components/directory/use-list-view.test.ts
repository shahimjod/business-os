import { describe, expect, it } from "vitest";
import { initialView, receive, request } from "./use-list-view";

type V = { q?: string | undefined; archived: boolean; cf?: string[] | undefined };
const defaults = { archived: false };
const at = (v: Partial<V> = {}): V => ({ archived: false, ...v });

describe("list view with navigations still pending", () => {
  it("an answer for an older request keeps the newer one and is not a foreign change", () => {
    let s = initialView(at());
    s = request(s, at({ q: "ab" }), defaults);
    s = request(s, at({ q: "abc" }), defaults);
    s = receive(s, at({ q: "ab" }), defaults);
    expect(s.latest).toEqual(at({ q: "abc" }));
    expect(s.foreign).toBe(0);
    s = receive(s, at({ q: "abc" }), defaults);
    expect(s).toMatchObject({ latest: at({ q: "abc" }), pending: [], foreign: 0 });
  });

  it("takes the server's view and reports it when it was not asked for (Back, a saved view)", () => {
    const s = receive(request(initialView(at()), at({ q: "ab" }), defaults), at({ archived: true }), defaults);
    expect(s).toMatchObject({ latest: at({ archived: true }), pending: [], foreign: 1 });
  });

  it("a refresh of the current view leaves a pending request alone", () => {
    const s = receive(request(initialView(at()), at({ archived: true }), defaults), at(), defaults);
    expect(s).toMatchObject({ latest: at({ archived: true }), foreign: 0 });
  });

  it("recognises its request whatever the order of the keys", () => {
    const asked: V = { cf: ["a:1"], archived: true, q: "x" };
    const s = receive(request(initialView(at()), asked, defaults), { q: "x", archived: true, cf: ["a:1"] }, defaults);
    expect(s).toMatchObject({ pending: [], foreign: 0 });
  });
});
