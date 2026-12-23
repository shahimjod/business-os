import type { SubjectType } from "@orbit/module-crm/service";

const BASE: Record<SubjectType, string> = { company: "/directory/companies", person: "/directory/people", deal: "/crm/deals" };

/** Record page tasks section a task belongs to. */
export const taskHref = (t: { subjectType: SubjectType; subjectId: string }) => `${BASE[t.subjectType]}/${t.subjectId}#tasks`;

export function groupByDay<T extends { dueDate: string }>(items: T[]): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const i of items) m.set(i.dueDate, [...(m.get(i.dueDate) ?? []), i]);
  return m;
}

/** taskCalendarInput accepts due dates in 2000-01-01..2100-12-31 only. */
export const inBounds = (from: string, to: string) => from >= "2000-01-01" && to <= "2100-12-31";
