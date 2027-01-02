import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as SelectPrimitive from "@radix-ui/react-select";
import { compile } from "tailwindcss";
import { describe, expect, it } from "vitest";
import { buttonVariants } from "../src/components/button";
import { DataTable } from "../src/components/data-table";
import { DialogContent, DialogFooter } from "../src/components/dialog";
import { DropdownMenuContent } from "../src/components/dropdown-menu";
import { FormField } from "../src/components/form-field";
import { PopoverContent } from "../src/components/popover";
import { SelectContent } from "../src/components/select";
import { contrastRatio, readTokens } from "../scripts/check-contrast";

type El = ReactElement<{ className?: string; children?: El | El[] }>;
const classes = (el: El, out: string[] = []): string[] => {
  out.push(...(el.props.className?.split(" ") ?? []));
  for (const c of [el.props.children].flat()) if (c && typeof c === "object") classes(c, out);
  return out;
};

describe("menus stay inside the screen and scroll", () => {
  it.each([
    ["select", () => SelectContent({}), "max-h-(--radix-select-content-available-height)"],
    ["popover", () => PopoverContent({}), "max-h-(--radix-popover-content-available-height)"],
  ])("%s", (_, render, limit) => expect(classes(render() as El)).toContain(limit));

  it("dropdown menu, and Tailwind generates the limit and the scroll", async () => {
    // The menu reads a context, so it has to be rendered; its source class list is checked through Tailwind.
    const src = DropdownMenuContent.toString();
    for (const name of ["max-h-(--radix-dropdown-menu-content-available-height)", "overflow-y-auto"]) expect(src).toContain(name);
    const { build } = await compile("@tailwind utilities;");
    expect(build(["max-h-(--radix-dropdown-menu-content-available-height)"])).toContain("max-height: var(--radix-dropdown-menu-content-available-height)");
  });
});

it("select shows that there is more to scroll to", () => {
  const types: unknown[] = [];
  const walk = (el: El) => {
    types.push(el.type);
    for (const c of [el.props.children].flat()) if (c && typeof c === "object") walk(c);
  };
  walk(SelectContent({}) as El);
  expect(types).toEqual(expect.arrayContaining([SelectPrimitive.ScrollUpButton, SelectPrimitive.ScrollDownButton]));
});

describe("required form field", () => {
  const field = (required?: boolean) =>
    renderToStaticMarkup(h(FormField, { label: "Name", required, children: (p) => h("input", p) }));
  it("shows a star that is not read out, and marks the control", () => {
    expect(field(true)).toContain('Name<span aria-hidden="true"> *</span></label>');
    expect(field(true)).toContain('aria-required="true"');
  });
  it("adds nothing otherwise", () => expect(field()).not.toMatch(/\*|aria-required/));
});

describe("dialog", () => {
  it("is never taller than the screen", () => {
    const c = classes(DialogContent({}) as El);
    expect(c).toContain("max-h-[calc(100dvh-2rem)]");
    expect(c).toContain("overflow-y-auto");
  });
  it("keeps its footer in sight", () => expect(classes(DialogFooter({}) as El)).toEqual(expect.arrayContaining(["sticky", "-bottom-6", "bg-surface-1"])));
});

describe("table lines and control borders", () => {
  const html = renderToStaticMarkup(
    h(DataTable<{ id: string }>, {
      caption: "c", columns: [{ id: "a" }, { id: "b" }], rows: [{ id: "1" }], getRowId: (r) => r.id,
      total: 1, page: 1, pageSize: 10, onPageChange: () => {}, sort: null, onSortChange: () => {},
    }),
  );
  it("fills the header and draws column lines", () => {
    expect(html).toMatch(/<thead class="bg-surface-2/);
    expect(html).toContain("[&amp;_td+td]:border-l");
  });
  // Without it, an sr-only header cell escapes a sideways-scrolling wrapper and widens the page.
  it("keeps the page buttons in sight when a wide table scrolls sideways", () => expect(html).toMatch(/sticky left-0 [^"]*max-w-\[100cqw\]/));
  it("keeps hidden header text inside the table box", () => expect(html).toMatch(/^<div class="relative /));
  it("secondary buttons have a control border", () => expect(buttonVariants({ variant: "secondary" })).toContain("border-border-strong"));
  it.each(["light", "dark"] as const)("%s: header text is readable and lines are visible", (theme) => {
    const t = readTokens(theme);
    expect(contrastRatio(t["text-muted"]!, t["surface-2"]!)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t["border"]!, t["surface-1"]!)).toBeGreaterThanOrEqual(1.4);
  });
});
