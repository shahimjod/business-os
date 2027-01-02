import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ModuleListPage } from "./list-page";

const base = {
  title: "Companies",
  viewsMenu: <span>VIEWS-MENU</span>,
  search: <input aria-label="Search" />,
  activeFilterCount: 0,
  children: <table />,
};
const render = (over: Partial<Parameters<typeof ModuleListPage>[0]> = {}) =>
  renderToStaticMarkup(<ModuleListPage {...base} {...over} />);

describe("ModuleListPage", () => {
  // Inside a flex column, auto side margins without a width shrink the page to its content.
  it("fills its column, whatever the table holds", () => {
    expect(render()).toMatch(/^<div class="mx-auto flex w-full max-w-7xl /);
  });
  it("prints the title and the rows, without search, views and filters", () => {
    const html = render({ filters: <p>F</p> });
    expect(html).toContain(">Print</button>");
    expect(html).toMatch(/print:hidden">[\s\S]*VIEWS-MENU/);
    expect(html).toMatch(/<aside[^>]*print:hidden/);
  });

  it("keeps the selection bar in sight, and only it", () => {
    const html = render({ selection: { count: 1, actions: null, onClear: () => {} } });
    expect(html).toMatch(/<div class="[^"]*print:hidden sticky -top-6 z-10 -my-2 bg-bg py-2"/);
    expect(html).toContain("scroll-mt-32");
    expect(render()).not.toMatch(/sticky -top-6|scroll-mt-32/);
  });

  it("gives the table its own scroll area on screen, not on paper", () => {
    expect(render()).toMatch(/lg:max-h-\[max\(20rem[^"]*lg:overflow-auto[^"]*print:max-h-none![^"]*print:overflow-visible!/);
  });

  it("shows the selection bar instead of the view row when count > 0", () => {
    const html = render({
      selection: { count: 2, actions: <button>Archive</button>, onClear: () => {} },
    });
    expect(html).toContain("2 selected");
    expect(html).not.toContain("VIEWS-MENU");
    expect(html).toContain('aria-live="polite"');
    expect(render()).toContain("VIEWS-MENU");
  });

  it("shows the limit note at 100", () => {
    const html = render({ selection: { count: 100, actions: null, onClear: () => {} } });
    expect(html).toContain("You can select up to 100 at a time");
  });

  it("hides the filter panel when filters is undefined", () => {
    const html = render();
    expect(html).not.toContain('<aside');
    expect(html).not.toContain(">Filters<");
    expect(render({ filters: <p>F</p> })).toContain('<aside aria-label="Filters"');
  });

  it("small-screen Filters button shows the active count", () => {
    const html = render({ filters: <p>F</p>, activeFilterCount: 2 });
    expect(html).toMatch(/Filters[\s\S]*<span[^>]*>2<\/span>/);
  });
});
