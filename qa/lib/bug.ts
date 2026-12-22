// Structured bug reports: qa/bugs/BUG-NNN.md, evidence in qa/bugs/evidence/BUG-NNN/.
import { redact } from "./redact.ts";

export const SEVERITIES = ["critical", "high", "medium", "low"] as const;
export const CLASSIFICATIONS = ["confirmed", "suspected", "enhancement", "expected"] as const;

export type BugInput = {
  title: string;
  module: string;
  severity: (typeof SEVERITIES)[number];
  classification: (typeof CLASSIFICATIONS)[number];
  role?: string;
  url?: string;
  steps: string[];
  expected: string;
  actual: string;
  consoleErrors?: string[];
  failedRequests?: string[];
  journey?: string;
  notes?: string;
};

export function nextBugId(existing: string[]): string {
  const nums = existing.map((n) => /^BUG-(\d+)\.md$/.exec(n)?.[1]).filter(Boolean).map(Number);
  return `BUG-${String((nums.length ? Math.max(...nums) : 0) + 1).padStart(3, "0")}`;
}

export function parseBugInput(raw: unknown): BugInput {
  const b = raw as Record<string, unknown>;
  for (const k of ["title", "module", "expected", "actual"]) {
    if (typeof b?.[k] !== "string" || !(b[k] as string).trim()) throw new Error(`bug input: "${k}" is required`);
  }
  if (!SEVERITIES.includes(b.severity as never)) throw new Error(`bug input: severity must be one of ${SEVERITIES.join(", ")}`);
  if (!CLASSIFICATIONS.includes(b.classification as never)) throw new Error(`bug input: classification must be one of ${CLASSIFICATIONS.join(", ")}`);
  if (!Array.isArray(b.steps) || b.steps.length === 0) throw new Error("bug input: steps must be a non-empty list");
  return b as BugInput;
}

const list = (items: string[] | undefined) => (items?.length ? items.map((i) => `- \`${i}\``).join("\n") : "- none");

export function renderBug(id: string, b: BugInput, opts: { secrets?: string[]; evidence?: string[]; date: string }): string {
  const md = `# ${id}: ${b.title}

| Field | Value |
|---|---|
| Severity | ${b.severity} |
| Classification | ${b.classification} |
| Module | ${b.module} |
| Role | ${b.role ?? "n/a"} |
| URL | ${b.url ?? "n/a"} |
| Found | ${opts.date} |
| Status | open |
| Regression journey | ${b.journey ?? "none yet"} |

## Steps to reproduce

${b.steps.map((s, i) => `${i + 1}. ${s}`).join("\n")}

## Expected

${b.expected}

## Actual

${b.actual}

## Console errors

${list(b.consoleErrors)}

## Failed requests

${list(b.failedRequests)}

## Evidence

${opts.evidence?.length ? opts.evidence.map((e) => (/\.(png|jpe?g)$/i.test(e) ? `![evidence](evidence/${e})` : `- [${e}](evidence/${e})`)).join("\n") : "- none"}
${b.notes ? `\n## Notes\n\n${b.notes}\n` : ""}`;
  return redact(md, { secrets: opts.secrets });
}
