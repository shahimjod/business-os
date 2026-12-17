const PROBE = "http://next.invalid";

/**
 * Post-auth redirect target from user input: a same-origin path, else "/". Control characters and backslashes
 * are rejected outright (URL parsers strip tab/CR/LF and treat `\` as `/`), then the parsed origin must match.
 */
export function safeNext(value: string | null | undefined): string {
  if (!value || !value.startsWith("/") || /[\u0000-\u001f\u007f\\]/.test(value)) return "/";
  try {
    const u = new URL(value, PROBE);
    return u.origin === PROBE ? u.pathname + u.search + u.hash : "/";
  } catch {
    return "/";
  }
}
