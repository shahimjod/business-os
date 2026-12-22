
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { BarCell } from "./bar-cell";

it("renders an accessible bar with its label and percentage", () => {
  const html = renderToStaticMarkup(
    <BarCell value={5} max={10} tone="accent" label="5" />,
  );

  expect(html).toContain('aria-hidden="true"');
  expect(html).toContain("width:50%");
  expect(html).toContain(">5</span>");
});

it("uses the requested danger tone", () => {
  const html = renderToStaticMarkup(
    <BarCell value={5} max={10} tone="danger" label="5" />,
  );

  expect(html).toContain("bg-danger");
});
