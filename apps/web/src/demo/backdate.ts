import { sql } from "drizzle-orm";
import type { Db } from "@orbit/db";
import { ARCHIVED_COMPANIES, ARCHIVED_PEOPLE, COMPANIES, PEOPLE_COUNT, UNLINKED_FROM, personAt } from "./data";
import { DEALS } from "./deals-data";
import { TASKS, NOTES } from "./activities-data";

const H = 3_600_000;
const D = 24 * H;
const SPAN_H = 56 * 24;
/**
 * Pinned create ages (DEALS index to hours ago). 1, 4, 8 are new this week, so Home's delta is small but not zero.
 * 22 is archived: old enough that archiving comes later and that it precedes its expected close date.
 */
const DEAL_PIN_H: Record<number, number> = { 1: 50, 4: 74, 8: 122, 22: 14 * 24 };
/** Same for COMPANIES: 29 is archived, so 28 is the newest company in the feed instead. */
const COMPANY_PIN_H: Record<number, number> = { 28: 26, 29: 10 * 24 };
const ENTITY_TYPES = ["company", "person", "deal", "note", "task"];

export type SeededIds = { companies: string[]; people: string[]; deals: string[]; notes: string[]; tasks: string[] };
type Times = { c: number; a?: number; x?: number };

/** Closed (won/lost) deals close at these ages (hours before now), in DEALS order: spread over the last ~3.5 months, 4 calendar months. */
const CLOSED_AGE_H = [13, 38 * 24, 70 * 24, 55 * 24, 100 * 24];
/** Pinned recent events (hours before now) so Home "Recent activity" is mixed. Keys are indexes into NOTES / TASKS. */
const NOTE_PIN_H: Record<number, number> = { 28: 6, 29: 30 };
const TASK_CREATED_PIN_H: Record<number, number> = { 21: 11 };
const TASK_DONE_PIN_H: Record<number, number> = { 7: 8 };

/**
 * Makes the freshly seeded history look lived-in: spreads created/closed/completed/archived times over the last weeks and
 * moves the matching audit rows with them. Deterministic (index-derived offsets). Runs as the table owner inside the demo
 * seed ONLY and every statement is scoped `tenant_id = <demo tenantId>`: audit_log is append-only for orbit_app/orbit_worker.
 */
export async function backdateDemo(owner: Db, tenantId: string, ids: SeededIds): Promise<void> {
  await owner.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.tenant_id', ${tenantId}, true)`);
    const now = (await tx.execute<{ ms: number }>(sql`select (extract(epoch from now()) * 1000)::float8 as ms`)).rows[0]!.ms;
    const iso = (ms: number) => new Date(ms).toISOString();
    const hi = now - 36 * H; // generic events stay older than this; only pinned ones and the newest records are fresher
    const spread = (n: number, i: number, baseH: number) => now - (baseH + (SPAN_H - baseH) * ((n - 1 - i) / (n - 1))) * H;
    const archiveAt = (c: number) => c + Math.max(0, hi - c) * 0.5;

    const company: Times[] = ids.companies.map((_, i) => ({ c: i in COMPANY_PIN_H ? now - COMPANY_PIN_H[i]! * H : spread(COMPANIES.length, i, 26) }));
    // Company contacts and unlinked people are spread separately, so only a few of them count as new this week.
    const person: Times[] = ids.people.map((_, i) => ({
      c: i < UNLINKED_FROM ? spread(UNLINKED_FROM, i, 200) : spread(PEOPLE_COUNT - UNLINKED_FROM, i - UNLINKED_FROM, 14),
    }));
    let k = 0;
    const deal: Times[] = DEALS.map((d, i) => {
      if (d.stage < 4) return { c: i in DEAL_PIN_H ? now - DEAL_PIN_H[i]! * H : spread(DEALS.length, i, 20) };
      const x = now - CLOSED_AGE_H[k]! * H;
      return { c: x - (14 + 3 * k++) * D, x };
    });
    // Nothing predates what it links to: company before its people and deals, person before their deals.
    DEALS.forEach((d, i) => (company[d.company]!.c = Math.min(company[d.company]!.c, deal[i]!.c - D)));
    person.forEach((p, i) => {
      const companyIdx = personAt(i).companyIdx;
      if (companyIdx !== null) p.c = Math.max(p.c, company[companyIdx]!.c + H);
    });
    DEALS.forEach((d, i) => (person[d.person]!.c = Math.min(person[d.person]!.c, deal[i]!.c - H)));
    for (const i of ARCHIVED_COMPANIES) company[i]!.a = archiveAt(company[i]!.c);
    for (const i of ARCHIVED_PEOPLE) person[i]!.a = archiveAt(person[i]!.c);
    DEALS.forEach((d, i) => d.archive && (deal[i]!.a = archiveAt(deal[i]!.c)));

    const subjectC = (s: "company" | "person" | "deal", i: number) => (s === "company" ? company : s === "person" ? person : deal)[i]!.c;
    const activityC = (subject: "company" | "person" | "deal", index: number, salt: number) => {
      const lo = Math.max(subjectC(subject, index), now - SPAN_H * H);
      return lo + (Math.max(lo, hi) - lo) * (salt % 100) / 100;
    };
    const note: Times[] = NOTES.map((x, i) => ({ c: i in NOTE_PIN_H ? now - NOTE_PIN_H[i]! * H : activityC(x.subject, x.index, i * 37 + 11) }));
    const task: Times[] = TASKS.map((x, i) => {
      const c = i in TASK_CREATED_PIN_H ? now - TASK_CREATED_PIN_H[i]! * H : activityC(x.subject, x.index, i * 53 + 7);
      return { c, x: x.done ? (i in TASK_DONE_PIN_H ? now - TASK_DONE_PIN_H[i]! * H : c + Math.max(0, hi - c) * 0.5) : undefined };
    });

    // The "Proposal sent" note (NOTES 22) follows the completion of the "Send proposal" task (TASKS 5).
    note[22]!.c = task[5]!.x! + H;

    const rows = (list: Times[], idList: string[]) =>
      JSON.stringify(list.map((t, i) => ({ id: idList[i], c: iso(t.c), a: t.a === undefined ? null : iso(t.a), x: t.x === undefined ? null : iso(t.x) })));
    const dir = (table: "companies" | "people") =>
      sql`update ${sql.raw(table)} t set created_at = v.c, updated_at = coalesce(v.a, v.c), archived_at = case when t.archived_at is not null then v.a end
          from jsonb_to_recordset(${rows(table === "companies" ? company : person, table === "companies" ? ids.companies : ids.people)}::jsonb) as v(id uuid, c timestamptz, a timestamptz, x timestamptz)
          where t.id = v.id and t.tenant_id = ${tenantId}`;
    await tx.execute(dir("companies"));
    await tx.execute(dir("people"));
    await tx.execute(sql`update deals t set created_at = v.c, updated_at = coalesce(v.x, v.a, v.c), archived_at = case when t.archived_at is not null then v.a end,
        closed_at = case when t.closed_at is not null then v.x end
      from jsonb_to_recordset(${rows(deal, ids.deals)}::jsonb) as v(id uuid, c timestamptz, a timestamptz, x timestamptz)
      where t.id = v.id and t.tenant_id = ${tenantId}`);
    const act = (list: Times[], idList: string[]) =>
      tx.execute(sql`update activities t set created_at = v.c, updated_at = coalesce(v.x, v.c), completed_at = case when t.completed_at is not null then v.x end
        from jsonb_to_recordset(${rows(list, idList)}::jsonb) as v(id uuid, c timestamptz, a timestamptz, x timestamptz)
        where t.id = v.id and t.tenant_id = ${tenantId}`);
    await act(note, ids.notes);
    await act(task, ids.tasks);

    // Audit rows follow their entity: create at created, deal.won/lost at closed, task.completed at completed, *.archived at archived.
    const byEntity = new Map<string, Times>();
    const put = (type: string, idList: string[], list: Times[]) => idList.forEach((id, i) => byEntity.set(`${type}:${id}`, list[i]!));
    put("company", ids.companies, company);
    put("person", ids.people, person);
    put("deal", ids.deals, deal);
    put("note", ids.notes, note);
    put("task", ids.tasks, task);
    const audit = (
      await tx.execute<{ id: string; entity_type: string; entity_id: string; action: string }>(
        sql`select id, entity_type, entity_id, action from audit_log where tenant_id = ${tenantId} and entity_type in (${sql.join(ENTITY_TYPES.map((t) => sql`${t}`), sql`, `)})`,
      )
    ).rows;
    const auditRows = audit.map((r) => {
      const t = byEntity.get(`${r.entity_type}:${r.entity_id}`);
      const at = !t ? undefined : /\.(won|lost|completed)$/.test(r.action) ? t.x : r.action.endsWith(".archived") ? t.a : t.c;
      return { id: r.id, c: iso(at ?? t?.c ?? now) };
    });
    await tx.execute(sql`update audit_log t set created_at = v.c from jsonb_to_recordset(${JSON.stringify(auditRows)}::jsonb) as v(id uuid, c timestamptz)
      where t.id = v.id and t.tenant_id = ${tenantId}`);
    // The organisation was set up before anything in it: memberships, and the setup audit rows (order preserved).
    const setup = iso(Math.min(...[...company, ...person, ...deal].map((t) => t.c)) - 2 * D);
    await tx.execute(sql`update memberships set created_at = ${setup}::timestamptz where tenant_id = ${tenantId}`);
    await tx.execute(sql`update audit_log t set created_at = ${setup}::timestamptz + r.rn * interval '1 second'
      from (select id, row_number() over (order by created_at, id) as rn from audit_log
            where tenant_id = ${tenantId} and entity_type not in (${sql.join(ENTITY_TYPES.map((e) => sql`${e}`), sql`, `)})) r
      where t.id = r.id and t.tenant_id = ${tenantId}`);
  });
}
