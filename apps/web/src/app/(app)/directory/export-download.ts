export type ExportOutcome =
  | { kind: "signedOut" }
  | { kind: "failed" }
  /** `total` is set only when the file holds fewer rows than the list. */
  | { kind: "file"; blob: Blob; filename: string; total?: number };

/** Fetches an export. Anything but a CSV answer is a failure, so no other page can be saved as a .csv file. */
export async function fetchExport(href: string, get: typeof fetch = fetch): Promise<ExportOutcome> {
  try {
    const res = await get(href);
    if (res.status === 401) return { kind: "signedOut" };
    if (!res.ok || !res.headers.get("content-type")?.startsWith("text/csv")) return { kind: "failed" };
    const total = res.headers.get("x-orbit-export-truncated") ? Number(res.headers.get("x-orbit-export-total")) : undefined;
    const filename = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "export.csv";
    return { kind: "file", blob: await res.blob(), filename, total };
  } catch {
    return { kind: "failed" };
  }
}
