import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ModuleRecordPage } from "./record-page";

const base = {
  breadcrumb: { label: "Companies", href: "/directory/companies" },
  title: "Acme Ltd",
  avatar: <span>AC</span>,
  summary: ["acme.com", "Sam Lee"],
  actions: <button>Edit</button>,
  sections: [
    { id: "overview", label: "Overview", content: <p>details</p> },
    { id: "people", label: "People", count: 3, content: <p>rows</p> },
  ],
};
const render = (over: Partial<Parameters<typeof ModuleRecordPage>[0]> = {}) =>
  renderToStaticMarkup(<ModuleRecordPage {...base} {...over} />);
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("ModuleRecordPage", () => {
  it("renders a rail link per section with its count", () => {
    const html = render();
    expect(html).toContain('<nav aria-label="Sections"');
    expect(html).toMatch(/<a [^>]*href="#people"[^>]*>People(?:<[^>]+>|\s)*3/);
    expect(html).toMatch(/href="#overview"[^>]*>Overview</);
    expect(html).toContain('id="people"');
  });

  it("hides the count when null", () => {
    const html = render({
      sections: [{ id: "people", label: "People", count: null, content: null }],
    });
    expect(html).toMatch(/href="#people"[^>]*>People<\/a>/);
  });

  it("omits the activity column when activity is undefined", () => {
    expect(render()).not.toContain('aria-labelledby="record-activity"');
    const withActivity = render({ activity: <p>edited</p> });
    expect(withActivity).toContain('aria-labelledby="record-activity"');
    expect(text(withActivity)).toContain("Activity");
  });

  it("breadcrumb marks the current page", () => {
    const html = render();
    expect(html).toContain('<nav aria-label="Breadcrumb"');
    expect(html).toMatch(/<li aria-current="page">Acme Ltd<\/li>/);
    expect(html).not.toMatch(/<h1[^>]*aria-current/);
    expect(html).toContain('href="/directory/companies"');
  });
});
