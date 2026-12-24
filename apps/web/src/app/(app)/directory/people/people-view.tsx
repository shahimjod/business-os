"use client";
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, Plus, Upload, X } from "lucide-react";
import { t } from "@orbit/core/i18n";
import {
  Badge,
  Button,
  DataTable,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  focusRing,
  type DataTableProps,
} from "@orbit/ui";
import { ColumnsMenu } from "@/components/directory/columns-menu";
import { FilterPanel } from "@/components/directory/filter-panel";
import type { MemberOption } from "@/components/directory/members";
import { OwnerSelect } from "@/components/directory/owner-select";
import { toSearchParams } from "@/components/directory/parse-view";
import { useColumns } from "@/components/directory/use-columns";
import type { CustomFields } from "@/components/custom-fields/values";
import type { MenuView } from "@/components/module/views-menu";
import { DirectoryViewsMenu } from "../directory-views-menu";
import { ModuleListPage } from "@/components/module/list-page";
import { useSelection } from "@/components/module/use-selection";
import { useToast } from "@/components/toaster";
import type { ActionResult } from "@/lib/action-result";
import {
  bulkArchivePeopleAction,
  bulkRestorePeopleAction,
  bulkSetPersonOwnerAction,
  loadMorePeopleAction,
} from "./actions";
import { NewPersonDialog } from "./new-person-dialog";

type Item = {
  id: string;
  firstName: string;
  lastName: string | null;
  email: string | null;
  jobTitle: string | null;
  companyId: string | null;
  ownerId: string;
  createdAt: Date;
  archivedAt: Date | null;
  canChange: boolean;
};
type View = {
  q?: string | undefined;
  owner: "any" | "me" | "team";
  created: "any" | "7d" | "30d" | "year";
  archived: boolean;
  sort: "name" | "created";
  dir: "asc" | "desc";
  company?: string | undefined;
  columns?: string[] | undefined;
};
type Bulk = { changed: string[]; skipped: number };
type Column = DataTableProps<Item>["columns"][number];

const OPTIONAL = ["email", "jobTitle", "company", "owner", "created"] as const;
const DEFAULT_COLUMNS = ["email", "jobTitle", "company", "owner"] as const;
const LIST = "/directory/people";
// fixed locale and zone: SSR and client must agree
const DATE = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });
const displayName = (p: Item) => [p.lastName, p.firstName].filter(Boolean).join(", ");
const dash = <span className="text-text-muted">—</span>;

export function PeopleView(props: {
  view: View;
  savedViews: MenuView[];
  canShareViews: boolean;
  viewsScope: string;
  defaults: object;
  items: Item[];
  nextCursor: string | null;
  companyNames: Record<string, string>;
  members: MemberOption[];
  company: { id: string; name: string } | null;
  /** Person fields of the New person form. */
  customFields: CustomFields;
  canCreate: boolean;
  canArchive: boolean;
  canUpdate: boolean;
  ownerChoices: readonly ("any" | "me" | "team")[];
}) {
  const { view } = props;
  const router = useRouter();
  const toast = useToast();
  const [, startTransition] = useTransition();
  const cols = useColumns("people", OPTIONAL, DEFAULT_COLUMNS);
  const [creating, setCreating] = useState(false);
  const [ownerOpen, setOwnerOpen] = useState(false);
  const [newOwner, setNewOwner] = useState<string | null>(null);
  const [q, setQ] = useState(view.q ?? "");
  // Back/forward changes ?q= without remounting: follow the URL.
  const [seenQ, setSeenQ] = useState(view.q);
  if (seenQ !== view.q) {
    setSeenQ(view.q);
    setQ(view.q ?? "");
  }
  // Extra pages belong to the server page they were loaded after; a refreshed page drops them.
  const [more, setMore] = useState<{ base: Item[]; items: Item[]; cursor: string | null; names: Record<string, string> } | null>(null);
  const extra = more && more.base === props.items ? more : null;
  const items = useMemo(() => (extra ? [...props.items, ...extra.items] : props.items), [props.items, extra]);
  const cursor = extra ? extra.cursor : props.nextCursor;
  const names = { ...props.companyNames, ...extra?.names };
  const ownerNames = new Map(props.members.map((m) => [m.id, m.name]));
  const ids = useMemo(() => items.map((i) => i.id), [items]);
  const sel = useSelection(ids);
  const chosen = items.filter((i) => sel.selected.has(i.id));

  const go = (next: View) => {
    const qs = toSearchParams(next, props.defaults);
    router.push(qs ? `${LIST}?${qs}` : LIST);
  };
  const refresh = () => startTransition(() => router.refresh());

  async function loadMore() {
    if (!cursor) return;
    const page = await loadMorePeopleAction(view, cursor);
    setMore({ base: props.items, items: [...(extra?.items ?? []), ...page.items], cursor: page.nextCursor, names: { ...extra?.names, ...page.companyNames } });
  }

  const fail = (r: Extract<ActionResult<Bulk>, { ok: false }>) => toast({ title: r.toast ?? t("errors.conflict"), tone: "danger" });
  const summary = (label: string, r: Bulk) => (r.skipped > 0 ? `${label}, ${t("directory.skippedCount", { count: r.skipped })}` : label);

  async function archive() {
    const r = await bulkArchivePeopleAction([...sel.selected]);
    if (!r.ok) return fail(r);
    sel.clear();
    toast({
      title: summary(t("directory.archivedCount", { count: r.data.changed.length }), r.data),
      action: {
        label: t("common.undo"),
        onClick: async () => {
          const u = await bulkRestorePeopleAction(r.data.changed);
          if (!u.ok) return fail(u);
          refresh();
        },
      },
    });
    refresh();
  }
  async function restore() {
    const r = await bulkRestorePeopleAction([...sel.selected]);
    if (!r.ok) return fail(r);
    sel.clear();
    toast({ title: summary(t("directory.people.restoredCount", { count: r.data.changed.length }), r.data) });
    refresh();
  }
  async function applyOwner() {
    if (!newOwner) return;
    const r = await bulkSetPersonOwnerAction([...sel.selected], newOwner);
    if (!r.ok) return fail(r);
    setOwnerOpen(false);
    sel.clear();
    toast({ title: summary(t("directory.changedOwnerCount", { count: r.data.changed.length }), r.data) });
    refresh();
  }

  const allArchived = chosen.length > 0 && chosen.every((c) => c.archivedAt);
  const someActive = chosen.some((c) => !c.archivedAt);
  const allChangeable = chosen.length > 0 && chosen.every((c) => c.canChange);
  const colList = [
    { key: "email", label: t("directory.field.email") },
    { key: "jobTitle", label: t("directory.field.jobTitle") },
    { key: "company", label: t("directory.field.company") },
    { key: "owner", label: t("directory.field.owner") },
    { key: "created", label: t("directory.field.created") },
  ];
  const activeFilters = (view.owner !== "any" ? 1 : 0) + (view.created !== "any" ? 1 : 0) + (view.archived ? 1 : 0) + (view.company ? 1 : 0);

  const columns: Column[] = [
    {
      id: "select",
      enableSorting: false,
      header: () => (
        <input
          type="checkbox"
          aria-label={t("directory.people.selectAll")}
          checked={items.length > 0 && items.every((i) => sel.selected.has(i.id))}
          onChange={sel.toggleAll}
          className={`size-4 accent-(--accent) ${focusRing}`}
        />
      ),
      cell: ({ row }) => (
        <input
          type="checkbox"
          aria-label={t("directory.people.selectRow", { name: displayName(row.original) })}
          checked={sel.selected.has(row.original.id)}
          disabled={sel.isDisabled(row.original.id)}
          onChange={() => sel.toggle(row.original.id)}
          className={`size-4 accent-(--accent) ${focusRing}`}
        />
      ),
    },
    {
      id: "name",
      header: t("directory.field.name"),
      accessorFn: displayName,
      cell: ({ row }) => (
        <span className="flex items-center gap-2">
          <Link href={`${LIST}/${row.original.id}`} className={`rounded-(--radius-sm) font-medium text-accent hover:underline ${focusRing}`}>
            {displayName(row.original)}
          </Link>
          {row.original.archivedAt && <Badge>{t("directory.archived")}</Badge>}
        </span>
      ),
    },
    ...(cols.visible.has("email")
      ? [{ id: "email", enableSorting: false, header: t("directory.field.email"), cell: ({ row }) => row.original.email ?? dash } satisfies Column]
      : []),
    ...(cols.visible.has("jobTitle")
      ? [{ id: "jobTitle", enableSorting: false, header: t("directory.field.jobTitle"), cell: ({ row }) => row.original.jobTitle ?? dash } satisfies Column]
      : []),
    ...(cols.visible.has("company")
      ? [
          {
            id: "company",
            enableSorting: false,
            header: t("directory.field.company"),
            cell: ({ row }) => {
              const id = row.original.companyId;
              const name = id ? names[id] : undefined;
              return id && name ? (
                <Link href={`/directory/companies/${id}`} className={`rounded-(--radius-sm) text-accent hover:underline ${focusRing}`}>
                  {name}
                </Link>
              ) : (
                dash
              );
            },
          } satisfies Column,
        ]
      : []),
    ...(cols.visible.has("owner")
      ? [{ id: "owner", enableSorting: false, header: t("directory.field.owner"), cell: ({ row }) => ownerNames.get(row.original.ownerId) ?? dash } satisfies Column]
      : []),
    ...(cols.visible.has("created")
      ? [
          {
            id: "created",
            header: t("directory.field.created"),
            accessorFn: (p: Item) => p.createdAt,
            cell: ({ row }) => <span className="tabular-nums">{DATE.format(new Date(row.original.createdAt))}</span>,
          } satisfies Column,
        ]
      : []),
  ];

  const filtered = activeFilters > 0 || !!view.q;
  return (
    <>
      <ModuleListPage
        title={t("directory.people")}
        viewsMenu={<DirectoryViewsMenu module="people" views={props.savedViews} currentQuery={toSearchParams(view, props.defaults)} canShare={props.canShareViews} scope={props.viewsScope} />}
        secondaryActions={
          <>
            {props.canCreate ? (
              <Button variant="secondary" asChild>
                <Link href="/directory/import/people">
                  <Upload aria-hidden className="size-4" />
                  {t("directory.import")}
                </Link>
              </Button>
            ) : null}
            {/* A plain anchor: a Link would prefetch the route, and every request writes an audit entry. */}
            <Button variant="secondary" asChild>
              <a href={`${LIST}/export?${toSearchParams(view, props.defaults)}`} download>
                <Download aria-hidden="true" className="size-4" />
                {t("directory.export")}
              </a>
            </Button>
          </>
        }
        primaryAction={
          props.canCreate ? (
            <Button onClick={() => setCreating(true)}>
              <Plus aria-hidden className="size-4" />
              {t("directory.newPerson")}
            </Button>
          ) : undefined
        }
        search={
          <form
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              go({ ...view, q: q.trim() || undefined });
            }}
            className="w-64"
          >
            <Input type="search" aria-label={t("directory.people.search")} placeholder={t("directory.people.searchPlaceholder")} value={q} onChange={(e) => setQ(e.target.value)} />
          </form>
        }
        columnsMenu={<ColumnsMenu columns={colList} visible={cols.visible} onToggle={cols.toggle} />}
        filters={<FilterPanel view={view} ownerOptions={props.ownerChoices} onChange={(next) => go(next)} />}
        activeFilterCount={activeFilters}
        selection={{
          count: sel.selected.size,
          onClear: sel.clear,
          actions: (
            <>
              {props.canArchive && someActive && <Button variant="secondary" onClick={archive}>{t("directory.archive")}</Button>}
              {props.canArchive && allArchived && <Button variant="secondary" onClick={restore}>{t("directory.restore")}</Button>}
              {props.canUpdate && allChangeable && props.members.length > 0 && (
                <Button variant="secondary" onClick={() => setOwnerOpen(true)}>{t("directory.changeOwner")}</Button>
              )}
            </>
          ),
        }}
      >
        {props.company && (
          <div className="mb-3">
            <Badge className="gap-1">
              {t("directory.people.companyChip", { name: props.company.name })}
              <button
                type="button"
                aria-label={t("directory.people.removeCompanyChip")}
                onClick={() => go({ ...view, company: undefined })}
                className={`rounded-(--radius-sm) ${focusRing}`}
              >
                <X aria-hidden className="size-3" />
              </button>
            </Badge>
          </div>
        )}
        <DataTable
          caption={t("directory.people")}
          columns={columns}
          rows={items}
          total={items.length}
          page={1}
          pageSize={Math.max(items.length, 1)}
          onPageChange={() => {}}
          sort={{ id: view.sort, desc: view.dir === "desc" }}
          onSortChange={(s) => go({ ...view, sort: (s?.id as View["sort"]) ?? "name", dir: s ? (s.desc ? "desc" : "asc") : "asc" })}
          empty={{
            title: filtered ? t("directory.people.emptyFiltered") : t("directory.people.empty"),
            ...(filtered ? {} : { description: t("directory.people.emptyHint") }),
          }}
          footer={cursor ? <Button variant="secondary" size="sm" onClick={loadMore}>{t("directory.loadMore")}</Button> : null}
        />
      </ModuleListPage>
      {props.canCreate && (
        <NewPersonDialog open={creating} onOpenChange={setCreating} presetCompany={props.company} customFields={props.customFields} onCreated={refresh} />
      )}
      <Dialog open={ownerOpen} onOpenChange={setOwnerOpen}>
        <DialogContent closeLabel={t("common.close")}>
          <DialogHeader>
            <DialogTitle>{t("directory.people.ownerTitle")}</DialogTitle>
          </DialogHeader>
          <OwnerSelect options={props.members} value={newOwner} onChange={setNewOwner} label={t("directory.field.owner")} />
          <DialogFooter>
            <Button variant="secondary" onClick={() => setOwnerOpen(false)}>{t("directory.people.cancel")}</Button>
            <Button disabled={!newOwner} onClick={applyOwner}>{t("directory.people.ownerApply")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
