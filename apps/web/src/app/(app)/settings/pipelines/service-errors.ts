import { ConflictError, ValidationError } from "@orbit/core";

/** The CRM service's custom validation issues that are not field mistakes, by path and message, as errors.* codes. */
const KNOWN_ISSUES: { path: string; message: RegExp; code: string }[] = [
  { path: "name", message: /^at most \d+ active pipelines$/, code: "pipeline_limit" },
  { path: "pipelineId", message: /^at most \d+ active stages per pipeline$/, code: "stage_limit" },
  { path: "ids", message: /^ids must list every active stage/, code: "conflict" }, // stale order: refresh
];

/** A known service limit / stale-order issue becomes a ConflictError (a toast via runAction); anything else is returned as is. */
export function serviceConflict(e: unknown): unknown {
  if (!(e instanceof ValidationError)) return e;
  const hit = KNOWN_ISSUES.find((k) => e.issues.some((i) => i.code === "custom" && i.path[0] === k.path && k.message.test(i.message)));
  return hit ? new ConflictError(hit.code) : e;
}
