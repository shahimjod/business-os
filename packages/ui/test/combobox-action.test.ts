import { Command } from "cmdk";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ComboboxItems, type ComboboxOption } from "../src/components/combobox";

// There is no DOM here: this checks which entry cmdk finds first, not the key presses themselves.
// The entries in order; the hidden one has no text. (data-value is set in the browser only.)
const entries = (options: ComboboxOption[]) => {
  const html = renderToStaticMarkup(h(Command, null, h(ComboboxItems, { options, value: null, onSelect: () => {} })));
  return [...html.matchAll(/<div[^>]*cmdk-item=""[^>]*>([^<]*)/g)].map((m) => m[1]);
};
const match = { value: "1", label: "Acme" };
const create = { value: "new", label: "Create", action: true as const };

describe("Combobox action entries", () => {
  it("an action first: a hidden entry takes cmdk's automatic selection", () => expect(entries([create])).toEqual(["", "Create"]));
  it("an action after matches: Enter still picks the first match", () => expect(entries([match, create])).toEqual(["Acme", "Create"]));
  it("no action: the list is as before", () => expect(entries([match])).toEqual(["Acme"]));
});
