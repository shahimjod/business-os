import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { PasswordInput } from "./password-input";

it("starts hidden; the toggle has a name, a state and does not submit the form", () => {
  const html = renderToStaticMarkup(<PasswordInput id="pw" name="password" autoComplete="new-password" minLength={8} required />);
  const [input, button] = [/<input[^>]*>/.exec(html)![0], /<button.*<\/button>/.exec(html)![0]];
  for (const part of ['type="password"', 'id="pw"', 'name="password"', 'autoComplete="new-password"', 'minLength="8"', "required"]) expect(input).toContain(part);
  for (const part of ['type="button"', 'aria-pressed="false"', 'aria-controls="pw"', "Show password"]) expect(button).toContain(part);
  expect(button).not.toContain("aria-label"); // a lookup by the label "Password" must find the input only
});
