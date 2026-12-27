"use client";
import { useState } from "react";
import Link from "next/link";
import { t } from "@orbit/core/i18n";
import type { MergeKind } from "@orbit/module-directory/service";
import { Button, EmptyState, focusRing } from "@orbit/ui";
import { MergeDialog, RecordLabel, type MergeRecord } from "@/components/directory/merge-dialog";

/** `count` may be more than `records`: the service returns at most 20 per group. */
export type Group = { title: string; count: number; records: MergeRecord[] };

/** Both duplicates pages. */
export function DuplicateGroups({ kind, groups, truncated, canMerge }: { kind: MergeKind; groups: Group[]; truncated: boolean; canMerge: boolean }) {
  const list = kind === "company" ? "/directory/companies" : "/directory/people";
  return (
    <>
      <nav aria-label={t("module.breadcrumb")} className="text-sm text-text-muted">
        <Link href={list} className={`rounded-(--radius-sm) hover:text-text ${focusRing}`}>
          {t(kind === "company" ? "directory.companies" : "directory.people")}
        </Link>
      </nav>
      <h1 className="text-xl font-semibold">{t(kind === "company" ? "directory.duplicates.companies" : "directory.duplicates.people")}</h1>
      {groups.length === 0 ? (
        <EmptyState
          title={t("directory.duplicates.empty")}
          {...(canMerge && { description: t(kind === "company" ? "directory.duplicates.emptyCompanies" : "directory.duplicates.emptyPeople") })}
        />
      ) : (
        // Keyed by title and records: a refresh after a merge mounts a changed group anew. A domain group and a name group can show the same records.
        groups.map((g, i) => <GroupCard key={[g.title, ...g.records.map((r) => r.id)].join()} id={`group-${i}`} kind={kind} list={list} group={g} canMerge={canMerge} />)
      )}
      {truncated && (
        <p className="text-sm text-text-muted">
          {t("directory.duplicates.truncated", { count: groups.length })}
          {canMerge && ` ${t("directory.duplicates.truncatedHint")}`}
        </p>
      )}
    </>
  );
}

function GroupCard({ id, kind, list, group, canMerge }: { id: string; kind: MergeKind; list: string; group: Group; canMerge: boolean }) {
  const [ticked, setTicked] = useState<string[]>([]);
  const choose = group.records.length > 2;
  const pair = choose ? group.records.filter((r) => ticked.includes(r.id)) : group.records;
  return (
    <section aria-labelledby={id} className="rounded-(--radius-md) border border-border bg-surface-1 wrap-anywhere">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2">
        <h2 id={id} className="text-sm font-medium">{group.title}</h2>
        {canMerge && (
          <MergeDialog
            kind={kind}
            records={pair}
            focusHeadingAfter
            onMerged={() => setTicked([])}
            trigger={
              <Button variant="secondary" disabled={pair.length !== 2} aria-describedby={id}>
                {t("directory.merge.action")}
              </Button>
            }
          />
        )}
      </div>
      {canMerge && choose && <p className="px-4 pt-2 text-sm text-text-muted">{t("directory.duplicates.pick")}</p>}
      <ul className="divide-y divide-border">
        {group.records.map((r) => (
          <li key={r.id} className="flex items-start gap-3 px-4 py-2 text-sm">
            {canMerge && choose && (
              <input
                type="checkbox"
                aria-label={[r.name, ...r.details].filter(Boolean).join(", ")}
                checked={ticked.includes(r.id)}
                disabled={ticked.length === 2 && !ticked.includes(r.id)}
                onChange={() => setTicked((s) => (s.includes(r.id) ? s.filter((x) => x !== r.id) : [...s, r.id]))}
                className={`mt-1 size-4 accent-(--accent) ${focusRing}`}
              />
            )}
            <Link href={`${list}/${r.id}`} className={`rounded-(--radius-sm) hover:underline ${focusRing}`}>
              <RecordLabel record={r} />
            </Link>
          </li>
        ))}
      </ul>
      {group.count > group.records.length && (
        <p className="border-t border-border px-4 py-2 text-sm text-text-muted">{t("directory.duplicates.shown", { shown: group.records.length, count: group.count })}</p>
      )}
    </section>
  );
}
