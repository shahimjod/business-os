// Strips secrets and personal data from QA evidence (console logs, request lists, bug text) before it is saved.

const TEST_EMAIL_DOMAINS = ["orbit.local", "example.com", "example.org", "test", "localhost"];

export function redact(text: string, opts: { secrets?: string[] } = {}): string {
  let out = text;
  for (const s of opts.secrets ?? []) if (s) out = out.split(s).join("[secret]");
  return (
    out
      // JSON values of sensitive keys: "password":"…", "clientSecret":"…", "token":"…"
      .replace(/("[A-Za-z_]*(?:password|secret|token|apiKey|api_key|cookie)[A-Za-z_]*"\s*:\s*)"[^"]*"/gi, '$1"[redacted]"')
      // key=value pairs in logs: password=…, secret=…
      .replace(/\b([\w-]*(?:password|passwd|secret|token))=[^\s&;"']+/gi, "$1=[redacted]")
      // header values
      .replace(/\b(set-cookie|cookie)\s*:\s*[^\n]*/gi, "$1: [redacted]")
      .replace(/\b(authorization)\s*:\s*[^\n]*/gi, "$1: [redacted]")
      .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/g, "Bearer [redacted]")
      // token-like query parameters
      .replace(/([?&](?:token|code|key|session[_a-z]*)=)[^&\s#"']+/gi, "$1[redacted]")
      // emails outside test domains
      .replace(/[A-Za-z0-9._%+-]+@([A-Za-z0-9.-]+\.[A-Za-z]{2,}|localhost)/g, (m, domain: string) =>
        TEST_EMAIL_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`)) ? m : "[email]",
      )
  );
}
