import { describe, expect, it } from "vitest";
import { compile } from "tailwindcss";
import { focusRing } from "../src/lib/cn";

describe("focusRing", () => {
  it("compiles so a focused element ends up with a solid outline", async () => {
    const { build } = await compile("@theme { --color-focus-ring: #4f46e5; }\n@tailwind utilities;");
    const css = build(focusRing.split(" "));
    // the base class hides the outline (--tw-outline-style: none) ...
    expect(css).toMatch(/\.outline-hidden\s*\{[^}]*outline-style:\s*none/);
    // ... so the focus-visible variant must explicitly restore a style, later in the cascade
    const solid = css.indexOf(".focus-visible\\:outline-solid:focus-visible");
    expect(solid).toBeGreaterThan(css.indexOf(".outline-hidden"));
    expect(css.slice(solid, css.indexOf("}", solid))).toMatch(/outline-style:\s*solid/);
    expect(css).toContain("outline-width: 2px");
    expect(css).toContain("outline-color: var(--color-focus-ring)");
  });
});
