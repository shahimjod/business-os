export type ExportOutcome =
  | { kind: "signedOut" }
  | { kind: "failed" }
  /** Another organization is active than the link's. */
  | { kind: "orgSwitched" }
  /** The hourly limit is used up for this long. */
  | { kind: "limited"; minutes: number }
  /** `truncated`: the list has more rows than the file holds. */
  | { kind: "file"; blob: Blob; filename: string; truncated: boolean };

/** Fetches an export. Anything but a CSV answer is a failure, so no other page can be saved as a .csv file. */
export async function fetchExport(href: string, get: typeof fetch = fetch): Promise<ExportOutcome> {
  try {
    const res = await get(href);
    if (res.status === 401) return { kind: "signedOut" };
    if (res.headers.has("x-orbit-org-switched")) return { kind: "orgSwitched" };
    const wait = Number(res.headers.get("retry-after"));
    if (res.status === 429 && wait > 0) return { kind: "limited", minutes: Math.ceil(wait / 60) };
    if (!res.ok || !res.headers.get("content-type")?.startsWith("text/csv")) return { kind: "failed" };
    const truncated = res.headers.has("x-orbit-export-truncated");
    const filename = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "export.csv";
    return { kind: "file", blob: await res.blob(), filename, truncated };
  } catch {
    return { kind: "failed" };
  }
}
