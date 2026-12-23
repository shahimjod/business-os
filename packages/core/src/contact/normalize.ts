function isValidDomain(domain: string): boolean {
  if (!domain || domain.length > 253 || !domain.includes(".")) {
    return false;
  }

  const labels = domain.split(".");
  const lastLabel = labels[labels.length - 1];

  if (!lastLabel || /^\d+$/.test(lastLabel)) {
    return false;
  }

  return labels.every(
    (label) =>
      label.length > 0 &&
      label.length <= 63 &&
      /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label),
  );
}

function parseHost(input: string): URL | null {
  const value = input.trim();

  if (!value || /\s/.test(value)) {
    return null;
  }

  const hasHttpScheme = /^https?:\/\//i.test(value);
  const hasPort = /^[a-z0-9.-]+:\d+(?:\/|$)/i.test(value);
  const hasUnsupportedScheme =
    /^[a-z][a-z0-9+.-]*:/i.test(value) &&
    !hasHttpScheme &&
    !hasPort;

  if (hasUnsupportedScheme) {
    return null;
  }

  try {
    const url = new URL(
      hasHttpScheme ? value : `https://${value}`,
    );

    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null;
    }

    if (url.username || url.password) {
      return null;
    }

    return url;
  } catch {
    return null;
  }
}

function cleanHost(url: URL): string {
  let domain = url.hostname.toLowerCase().replace(/\.$/, "");

  if (domain.startsWith("www.")) {
    domain = domain.slice(4);
  }

  return domain;
}

export function normalizeEmail(input: string): string | null {
  const value = input.trim().toLowerCase();

  if (!value || /\s/.test(value)) {
    return null;
  }

  const parts = value.split("@");

  if (parts.length !== 2) {
    return null;
  }

  const [local, domain] = parts;

  if (!local || !domain || domain.includes("..") || !isValidDomain(domain)) {
    return null;
  }

  return value;
}

export function normalizeDomain(input: string): string | null {
  const url = parseHost(input);

  if (!url) {
    return null;
  }

  const domain = cleanHost(url);

  return isValidDomain(domain) ? domain : null;
}

export function normalizeWebsite(input: string): string | null {
  const url = parseHost(input);

  if (!url) {
    return null;
  }

  const domain = cleanHost(url);

  if (!isValidDomain(domain)) {
    return null;
  }

  return `https://${domain}${url.pathname || "/"}`;
}

export function normalizePhone(input: string): string | null {
  const value = input.trim();

  if (!value) {
    return null;
  }

  const hasInvalidCharacters = [...value].some(
    (character) =>
      !(
        (character >= "0" && character <= "9") ||
        " +().-[]".includes(character)
      ),
  );

  if (hasInvalidCharacters) {
    return null;
  }

  if (value.includes("+") && !value.startsWith("+")) {
    return null;
  }

  if (value.slice(1).includes("+")) {
    return null;
  }

  const digits = value.replace(/\D/g, "");

  if (digits.length < 6 || digits.length > 15) {
    return null;
  }

  return `${value.startsWith("+") ? "+" : ""}${digits}`;
}
