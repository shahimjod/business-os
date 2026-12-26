/** Cursor pages can repeat a record that was re-sorted between loads; two rows must not share a key. Keeps the first. */
export function uniqueRows<T>(rows: T[], getRowId: (row: T) => string): T[] {
  const byId = new Map<string, T>();
  for (const row of rows) if (!byId.has(getRowId(row))) byId.set(getRowId(row), row);
  return byId.size === rows.length ? rows : [...byId.values()];
}
