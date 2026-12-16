export type PageRange = { from: number; to: number; lastPage: number; outOfRange: boolean };

/** Display range for server-side pagination. `page` is 1-based; out-of-range pages clamp to the last page. */
export function pageRange(page: number, pageSize: number, total: number): PageRange {
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  const outOfRange = total > 0 && page > lastPage;
  const p = Math.min(Math.max(page, 1), lastPage);
  return { from: total === 0 ? 0 : (p - 1) * pageSize + 1, to: Math.min(p * pageSize, total), lastPage, outOfRange };
}
