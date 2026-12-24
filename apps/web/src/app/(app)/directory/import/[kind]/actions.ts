"use server";
import type { ImportChunkResult } from "@orbit/module-directory/csv";
import { importCompanies, importPeople } from "@orbit/module-directory/service";
import { runAction, type ActionResult } from "@/lib/action-result";
import { getRequestContext } from "@/lib/request-context";

// `rows: unknown` is deliberate: the input is untrusted and the service's zod schema is the gate (the casts only satisfy types).

export async function importCompaniesChunkAction(rows: unknown): Promise<ActionResult<ImportChunkResult>> {
  const ctx = await getRequestContext();
  return runAction(() => importCompanies(ctx, { rows } as Parameters<typeof importCompanies>[1]));
}

export async function importPeopleChunkAction(rows: unknown): Promise<ActionResult<ImportChunkResult>> {
  const ctx = await getRequestContext();
  return runAction(() => importPeople(ctx, { rows } as Parameters<typeof importPeople>[1]));
}
