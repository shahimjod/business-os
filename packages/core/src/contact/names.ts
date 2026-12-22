export function personDisplayName(
  first: string,
  last?: string | null,
): string {
  return [first.trim(), last?.trim()]
    .filter(Boolean)
    .join(" ");
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);

  if (parts.length === 0) {
    return "?";
  }

  return parts
    .map((part) => [...part][0]?.toUpperCase() ?? "")
    .slice(0, 2)
    .join("");
}
