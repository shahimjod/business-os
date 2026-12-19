export function personDisplayName(first: string, last?: string | null): string {
  const firstName = first.trim();
  const lastName = last?.trim();

  return [firstName, lastName].filter(Boolean).join(" ");
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);

  if (parts.length === 0) return "?";

  return parts
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}
