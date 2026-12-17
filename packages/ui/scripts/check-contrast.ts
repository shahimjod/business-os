import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

function parseHex(hex: string): [number, number, number] {
  let h = hex.trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(h)) h = [...h].map((c) => c + c).join("");
  if (!/^[0-9a-f]{6}$/i.test(h)) throw new Error(`Unsupported color "${hex}" (use #rgb or #rrggbb)`);
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

function luminance(hex: string): number {
  const [r, g, b] = parseHex(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.x contrast ratio between two hex colors. */
export function contrastRatio(fg: string, bg: string): number {
  const [a, b] = [luminance(fg), luminance(bg)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function block(css: string, selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`tokens.css: missing ${selector} block`);
  const body = css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start));
  const out: Record<string, string> = {};
  for (const m of body.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) out[m[1]!] = m[2]!.trim();
  return out;
}

/** Tokens for a theme; dark = light values overridden by the dark block. */
export function readTokens(theme: "light" | "dark"): Record<string, string> {
  const css = readFileSync(new URL("../src/tokens.css", import.meta.url), "utf8");
  const light = block(css, ":root");
  return theme === "light" ? light : { ...light, ...block(css, '[data-theme="dark"]') };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const theme of ["light", "dark"] as const) {
    const t = readTokens(theme);
    for (const [fg, bg] of [["text", "bg"], ["text", "surface-1"], ["text-muted", "bg"], ["text-muted", "surface-1"], ["accent-fg", "accent"], ["danger", "bg"], ["focus-ring", "bg"]] as const)
      console.log(theme.padEnd(5), `${fg}/${bg}`.padEnd(24), contrastRatio(t[fg]!, t[bg]!).toFixed(2));
  }
}
