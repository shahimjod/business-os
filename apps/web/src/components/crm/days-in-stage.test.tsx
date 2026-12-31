import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DaysInStage, daysInStage } from "./days-in-stage";

describe("daysInStage", () => {
  it("returns 0 when both dates are the same", () => {
    expect(daysInStage("2026-12-29", "2026-12-29")).toBe(0);
  });

  it("returns 1 for one calendar day", () => {
    expect(daysInStage("2026-12-28", "2026-12-29")).toBe(1);
  });

  it("calculates days across a month boundary", () => {
    expect(daysInStage("2026-11-30", "2026-12-02")).toBe(2);
  });

  it("calculates days across a year boundary", () => {
    expect(daysInStage("2026-12-31", "2027-01-02")).toBe(2);
  });

  it("handles leap day", () => {
    expect(daysInStage("2028-02-28", "2028-03-01")).toBe(2);
  });

  it("returns 0 when the since date is in the future", () => {
    expect(daysInStage("2026-12-30", "2026-12-29")).toBe(0);
  });
});

describe("DaysInStage component", () => {
  it("shows the today label when the deal entered the stage today", () => {
    const html = renderToStaticMarkup(
      <DaysInStage since="2026-12-29" today="2026-12-29" status="open" />,
    );

    expect(html).toContain("Moved to this stage today");
  });

  it("shows the singular label for one day", () => {
    const html = renderToStaticMarkup(
      <DaysInStage since="2026-12-28" today="2026-12-29" status="open" />,
    );

    expect(html).toContain("1 day in stage");
  });

  it("shows the plural label for multiple days", () => {
    const html = renderToStaticMarkup(
      <DaysInStage since="2026-12-26" today="2026-12-29" status="open" />,
    );

    expect(html).toContain("3 days in stage");
  });

  it("uses a neutral tone at exactly the stuck threshold", () => {
    const html = renderToStaticMarkup(
      <DaysInStage
        since="2026-12-19"
        today="2026-12-29"
        status="open"
        stuckAfter={10}
      />,
    );

    expect(html).toContain("10 days in stage");
    expect(html).not.toContain("border-warning");
  });

  it("uses a warning tone and stuck label above the threshold", () => {
    const html = renderToStaticMarkup(
      <DaysInStage
        since="2026-12-18"
        today="2026-12-29"
        status="open"
        stuckAfter={10}
      />,
    );

    expect(html).toContain("Stuck for 11 days");
    expect(html).toContain("border-warning");
  });

  it("renders nothing for won deals", () => {
    const html = renderToStaticMarkup(
      <DaysInStage since="2026-12-20" today="2026-12-29" status="won" />,
    );

    expect(html).toBe("");
  });

  it("renders nothing for lost deals", () => {
    const html = renderToStaticMarkup(
      <DaysInStage since="2026-12-20" today="2026-12-29" status="lost" />,
    );

    expect(html).toBe("");
  });
});