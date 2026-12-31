import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { formatAmount } from "../crm/money";
import { LineEditor } from "./line-editor";
import { emptyLine } from "./line-editor-state";

const line = (key: string) => emptyLine(key, { accountId: "acc", taxRateId: null });

const render = (disabled = false) =>
  renderToStaticMarkup(
    <LineEditor
      lines={[line("a"), line("b")]}
      onChange={() => {}}
      currency="INR"
      taxRates={[{ id: "gst", name: "GST 18%" }]}
      accounts={[{ id: "acc", name: "Sales" }]}
      amounts={{ a: 123456n, b: null }}
      totals={null}
      disabled={disabled}
    />,
  );

it("shows the given amounts and a dash for null", () => {
  const html = render();
  expect(html).toContain(formatAmount(123456n, "INR"));
  expect(html).toContain("–");
});

it("names each remove button by its line", () => {
  const html = render();
  expect(html).toContain("Remove line 1");
  expect(html).toContain("Remove line 2");
});

it("disables every control", () => {
  const controls = render(true).match(/<(input|select|textarea|button)\b[^>]*>/g) ?? [];
  expect(controls.length).toBeGreaterThan(0);
  for (const control of controls) expect(control).toContain('disabled=""');
});