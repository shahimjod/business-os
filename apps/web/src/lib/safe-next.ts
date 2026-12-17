const PROBE = "http://next.invalid";

/**
 * Post-auth redirect target from user input: a same-origin path, else "/". Control characters and backslashes
 * are rejected outright (URL parsers strip tab/CR/LF and treat `\` as `/`). The parsed result is checked too:
 * dot segments can normalize `/.//host` into a protocol-relative `//host`.
 */
export function safeNext(value: string | null | undefined): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || /[\u0000-\u001f\u007f\\]/.test(value)) return "/";
  try {
    const u = new URL(value, PROBE);
    const out = u.pathname + u.search + u.hash;
    return u.origin === PROBE && out.startsWith("/") && !out.startsWith("//") ? out : "/";
  } catch {
    return "/";
  }
}
