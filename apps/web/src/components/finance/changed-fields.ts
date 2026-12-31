/** What an edit form sends: the fields that differ from what it was opened with. Anything else could overwrite a newer value. */
export const changedFields = <T extends object>(base: T, next: T): Partial<T> =>
  Object.fromEntries(Object.entries(next).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(base[key as keyof T]))) as Partial<T>;
