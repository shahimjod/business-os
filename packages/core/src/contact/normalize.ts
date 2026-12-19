function isValidDomain(domain: string): boolean {
  if (!domain || domain.length > 253 || !domain.includes(".")) return false;

  const labels = domain.split(".");
  return labels.every(
    (label) =>
      label.length > 0 &&
      label.length <= 63 &&
      /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label),
  );
}

function parseHost(input: string): URL | null {
  const value = input.trim();

  if (!value || /\s/.test(value)) return null;

  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`);

    if (url.username || url.password) return null;

    return url;
  } catch {
    return null;
  }
}

export function normalizeEmail(input: string): string | null {
  const value = input.trim().toLowerCase();

  if (!value || /\s/.test(value)) return null;

  const parts = value.split("@");
  if (parts.length !== 2) return null;

  const [local, domain] = parts;

  if (!local || !domain || !isValidDomain(domain)) return null;

  return value;
}

export function normalizeDomain(input: string): string | null {
  const url = parseHost(input);
  if (!url) return null;

  let domain = url.hostname.toLowerCase().replace(/\.$/, "");

  if (domain.startsWith("www.")) {
    domain = domain.slice(4);
  }

  return isValidDomain(domain) ? domain : null;
}

export function normalizeWebsite(input: string): string | null {
  const url = parseHost(input);
  if (!url) return null;

  let domain = url.hostname.toLowerCase().replace(/\.$/, "");

  if (domain.startsWith("www.")) {
    domain = domain.slice(4);
  }

  if (!isValidDomain(domain)) return null;

  const path = url.pathname || "/";

  return `https://${domain}${path}`;
}

export function normalizePhone(input: string): string | null {
  const value = input.trim();

  if (!value) return null;

  if (!/^\+?[\d\s().-]+$/.test(value)) return null;

  const digits = value.replace(/\D/g, "");

  if (digits.length < 6 || digits.length > 15) return null;

  return `${value.startsWith("+") ? "+" : ""}${digits}`;
}
