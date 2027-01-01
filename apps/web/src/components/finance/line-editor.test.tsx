import { t } from "@orbit/core/i18n";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { formatAmount } from "../money";
import { LineEditor } from "./line-editor";
import { emptyLine } from "./line-editor-state";

const line = (key: string) => emptyLine(key, { accountId: "acc", taxRateId: null });

const render = (props: Partial<Parameters<typeof LineEditor>[0]> = {}) =>
  renderToStaticMarkup(
    <LineEditor
      lines={[line("a"), line("b")]}
      onChange={() => {}}
      currency="INR"
      taxRates={[{ id: "gst", name: "GST 18%" }]}
      accounts={[{ id: "acc", name: "Sales" }]}
      amounts={{ a: 123456n, b: null }}
      totals={null}
      {...props}
    />,
  );

it("shows the given amounts and a dash for null", () => {
  const html = render();
  expect(html).toContain(formatAmount(123456n, "INR"));
  expect(html).toContain("–");
});

it("shows the given totals", () => {
  const html = render({ totals: { net: 100000n, taxes: [{ label: "CGST 9%", amount: 9000n }], total: 109000n } });
  expect(html).toContain("CGST 9%");
  for (const amount of [100000n, 9000n, 109000n]) expect(html).toContain(formatAmount(amount, "INR"));
});

it("names each remove button by its line", () => {
  const html = render();
  expect(html).toContain("Remove line 1");
  expect(html).toContain("Remove line 2");
});

it("disables every control", () => {
  const controls = render({ disabled: true }).match(/<(input|select|textarea|button)\b[^>]*>/g) ?? [];
  expect(controls.length).toBeGreaterThan(0);
  for (const control of controls) expect(control).toContain('disabled=""');
});

it("shows the Arabic field only when bilingual", () => {
  expect(render()).not.toContain('lang="ar"');
  const html = render({ bilingual: true });
  expect(html).toContain('lang="ar"');
  expect(html).toContain('dir="rtl"');
});

it("requires the Arabic description when bilingual", () => {
  const filled = { ...line("a"), description: "Item", unitPrice: "10" };
  const show = (descriptionAr: string) =>
    render({ lines: [{ ...filled, descriptionAr }], bilingual: true, showErrors: true });
  expect(show("")).toContain(t("errors.required"));
  expect(show("تفاح")).not.toContain(t("errors.required"));
});