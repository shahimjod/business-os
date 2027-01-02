import { Dialog } from "@orbit/ui";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { CancelButton } from "./cancel-button";

it("never submits and cannot be used while a save runs", () => {
  const render = (disabled: boolean) => renderToStaticMarkup(<Dialog open><CancelButton disabled={disabled} /></Dialog>);
  expect(render(false)).toContain('type="button"');
  expect(render(false)).not.toContain('disabled=""');
  expect(render(true)).toContain('disabled=""');
});
