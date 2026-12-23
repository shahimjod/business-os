"use server";
import { searchRecords, searchRecordsInput, type SearchHit } from "@orbit/module-crm/search";
import { getRequestContext } from "@/lib/request-context";

/** ⌘K record search. Invalid text (too short or long) returns [] instead of an error. */
export async function searchRecordsAction(q: string): Promise<SearchHit[]> {
  const parsed = searchRecordsInput.safeParse({ q });
  if (!parsed.success) return [];
  return searchRecords(await getRequestContext(), parsed.data);
}
