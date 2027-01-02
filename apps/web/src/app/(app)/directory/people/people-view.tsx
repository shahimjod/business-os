"use client";
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Upload } from "lucide-react";
import { t } from "@orbit/core/i18n";
import {
  Badge,
  Button,
  DataTable,
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  focusRing,
  type DataTableProps,
} from "@orbit/ui";
import { CellText } from "@/components/directory/cell-text";
import { ColumnsMenu } from "@/components/directory/columns-menu";
import { createdDetail } from "@/components/directory/created-detail";
import type { FieldFilterOptions } from "@/components/directory/field-filters";
import { FilterChips } from "@/components/directory/filter-chips";
import { FilterPanel } from "@/components/directory/filter-panel";
import type { MemberOption } from "@/components/directory/members";
import { MergeDialog } from "@/components/directory/merge-dialog";
import { OwnerSelect } from "@/components/directory/owner-select";
import { toSearchParams } from "@/components/directory/parse-view";
import { useColumns } from "@/components/directory/use-columns";
import { useListView } from "@/components/directory/use-list-view";
import type { CustomFields } from "@/components/custom-fields/values";
import type { MenuView } from "@/components/module/views-menu";
import { DirectoryViewsMenu } from "../directory-views-menu";
import { ExportButton } from "../export-button";
import { ModuleListPage } from "@/components/module/list-page";
import { PrintedRows } from "@/components/module/print";
import { useSelection } from "@/components/module/use-selection";
import { useOrgAction } from "@/components/shell/shown-org";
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
  cf?: string[] | undefined;
  f?: string[] | undefined;
  columns?: string[] | undefined;
};
type Bulk = { changed: string[]; skipped: number };
type Column = DataTableProps<Item>["columns"][number];

const OPTIONAL = ["email", "jobTitle", "company", "owner", "created"] as const;
const DEFAULT_COLUMNS = ["email", "jobTitle", "company", "owner"] as const;
const LIST = "/directory/people";
// fixed locale and zone: SSR and client must agree
const DATE = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });
const displayName = (p: Item) => [p.firstName, p.lastName].filter(Boolean).join(" ");
const dash = <span className="text-text-muted">—</span>;
const text = (value: string | null | undefined) => (value ? <CellText text={value} /> : dash);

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
  /** Person fields of the filter panel and the New person form. */
  customFields: CustomFields;
  fieldFilters: FieldFilterOptions;
  canCreate: boolean;
  /** Open the New person dialog. */
  openNew: boolean;
  canArchive: boolean;
  canUpdate: boolean;
  canMerge: boolean;
  /** Organization time zone, for the creation times in the merge dialog. */
  timeZone: string;
  ownerChoices: readonly ("any" | "me" | "team")[];
}) {
  const router = useRouter();
  const listUrl = (query: string) => (query ? `${LIST}?${query}` : LIST);
  // `view` is the one asked for while it loads; `props.view` is the one the rows belong to. Typing replaces the history entry.
  const { view, go, search } = useListView(props.view, props.defaults, (query, replace) => router[replace ? "replace" : "push"](listUrl(query)));
  const toast = useToast();
  const [, startTransition] = useTransition();
  const cols = useColumns("people", OPTIONAL, DEFAULT_COLUMNS);
  // ?new=1 (Ctrl+K) arrives by client navigation too.
  const [creating, setCreating] = useState(props.openNew);
  const [seenNew, setSeenNew] = useState(props.openNew);
  if (seenNew !== props.openNew) {
    setSeenNew(props.openNew);
    if (props.openNew) setCreating(true);
  }
  const bulkArchivePeople = useOrgAction(bulkArchivePeopleAction);
  const bulkRestorePeople = useOrgAction(bulkRestorePeopleAction);
  const bulkSetPersonOwner = useOrgAction(bulkSetPersonOwnerAction);
  const [ownerOpen, setOwnerOpen] = useState(false);
  const [assigning, startAssign] = useTransition();
  const [newOwner, setNewOwner] = useState<string | null>(null);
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

  const refresh = () => startTransition(() => router.refresh());

  async function loadMore() {
    if (!cursor) return;
    const page = await loadMorePeopleAction(props.view, cursor);
    setMore({ base: props.items, items: [...(extra?.items ?? []), ...page.items], cursor: page.nextCursor, names: { ...extra?.names, ...page.companyNames } });
  }

  const fail = (r: Extract<ActionResult<Bulk>, { ok: false }>) => toast({ title: r.toast ?? t("errors.conflict"), tone: "danger" });
  const summary = (label: string, r: Bulk) => (r.skipped > 0 ? `${label}, ${t("directory.skippedCount", { count: r.skipped })}` : label);

  async function archive() {
    const r = await bulkArchivePeople([...sel.selected]);
    if (!r.ok) return fail(r);
    sel.clear();
    toast({
      title: summary(t("directory.archivedCount", { count: r.data.changed.length }), r.data),
      action: {
        label: t("common.undo"),
        onClick: async () => {
          const u = await bulkRestorePeople(r.data.changed);
          if (!u.ok) return fail(u);
          refresh();
        },
      },
    });
    refresh();
  }
  async function restore() {
    const r = await bulkRestorePeople([...sel.selected]);
    if (!r.ok) return fail(r);
    sel.clear();
    toast({ title: summary(t("directory.people.restoredCount", { count: r.data.changed.length }), r.data) });
    refresh();
  }
  async function applyOwner() {
    if (!newOwner) return;
    const r = await bulkSetPersonOwner([...sel.selected], newOwner);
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
  const activeFilters = (view.owner !== "any" ? 1 : 0) + (view.created !== "any" ? 1 : 0) + (view.archived ? 1 : 0) + (view.company ? 1 : 0) + (view.cf?.length ?? 0) + (view.f?.length ?? 0);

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
      header: t("directory.field.nameByLast"), // the server sorts by last name
      accessorFn: displayName,
      cell: ({ row }) => (
        <span className="flex items-center gap-2">
          <Link href={`${LIST}/${row.original.id}`} className={`rounded-(--radius-sm) font-medium text-accent hover:underline ${focusRing}`}>
            <CellText text={displayName(row.original)} />
          </Link>
          {row.original.archivedAt && <Badge>{t("directory.archived")}</Badge>}
        </span>
      ),
    },
    ...(cols.visible.has("email")
      ? [{ id: "email", enableSorting: false, header: t("directory.field.email"), cell: ({ row }) => text(row.original.email) } satisfies Column]
      : []),
    ...(cols.visible.has("jobTitle")
      ? [{ id: "jobTitle", enableSorting: false, header: t("directory.field.jobTitle"), cell: ({ row }) => text(row.original.jobTitle) } satisfies Column]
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
                  <CellText text={name} />
                </Link>
              ) : (
                dash
              );
            },
          } satisfies Column,
        ]
      : []),
    ...(cols.visible.has("owner")
      ? [{ id: "owner", enableSorting: false, header: t("directory.field.owner"), cell: ({ row }) => text(ownerNames.get(row.original.ownerId)) } satisfies Column]
      : []),
    ...(cols.visible.has("created")
      ? [
          {
            id: "created",
            header: t("directory.field.created"),
            accessorFn: (p: Item) => p.createdAt,
            cell: ({ row }) => <span className="whitespace-nowrap tabular-nums">{DATE.format(new Date(row.original.createdAt))}</span>,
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
            <Button variant="secondary" asChild>
              <Link href={`${LIST}/duplicates`}>{t("directory.duplicates.find")}</Link>
            </Button>
            <ExportButton list={`${LIST}/export?${toSearchParams(view, props.defaults)}`} />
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
              search.submit();
            }}
            className="w-64"
          >
            <Input type="search" aria-label={t("directory.people.search")} placeholder={t("directory.people.searchPlaceholder")} value={search.q} onChange={(e) => search.onType(e.target.value)} onBlur={search.submit} />
          </form>
        }
        columnsMenu={<ColumnsMenu columns={colList} visible={cols.visible} onToggle={cols.toggle} />}
        filters={<FilterPanel view={view} ownerOptions={props.ownerChoices} customFields={props.customFields} fieldFilters={props.fieldFilters} onChange={(next) => go(next)} />}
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
              <ExportButton label={t("directory.exportSelected")} list={`${LIST}/export?${toSearchParams({ archived: props.view.archived, sort: props.view.sort, dir: props.view.dir, ids: [...sel.selected] }, props.defaults)}`} />
              {props.canMerge && chosen.length === 2 && !chosen.some((c) => c.archivedAt) && (
                <MergeDialog
                  kind="person"
                  records={chosen.map((c) => ({
                    id: c.id,
                    name: displayName(c),
                    details: [c.email, c.companyId ? names[c.companyId] : null, ownerNames.get(c.ownerId), createdDetail(c.createdAt, props.timeZone)],
                  }))}
                  trigger={<Button variant="secondary">{t("directory.merge.action")}</Button>}
                  onMerged={sel.clear}
                />
              )}
            </>
          ),
        }}
      >
        <FilterChips
          view={view}
          customFields={props.customFields}
          onChange={(next) => go(next)}
          extra={
            props.company && view.company
              ? [{
                  key: "company",
                  text: t("directory.people.companyChip", { name: props.company.name }),
                  removeLabel: t("directory.people.removeCompanyChip"),
                  onRemove: () => go({ ...view, company: undefined }),
                }]
              : []
          }
        />
        <DataTable
          caption={t("directory.people")}
          columns={columns}
          rows={items}
          getRowId={(row) => row.id}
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
          footer={cursor ? <><Button variant="secondary" size="sm" onClick={loadMore}>{t("directory.loadMore")}</Button><PrintedRows count={items.length} /></> : null}
        />
      </ModuleListPage>
      {props.canCreate && (
        <NewPersonDialog open={creating} onOpenChange={(o) => {
          setCreating(o);
          // Drops ?new=1, so that reload and Back do not reopen the dialog.
          if (!o && props.openNew) router.replace(listUrl(toSearchParams(view, props.defaults)));
        }} presetCompany={props.company} customFields={props.customFields} onCreated={refresh} />
      )}
      <Dialog open={ownerOpen} onOpenChange={setOwnerOpen}>
        <DialogContent closeLabel={t("common.close")}>
          <DialogHeader>
            <DialogTitle>{t("directory.people.ownerTitle")}</DialogTitle>
          </DialogHeader>
          <OwnerSelect options={props.members} value={newOwner} onChange={setNewOwner} label={t("directory.field.owner")} />
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="secondary" disabled={assigning}>{t("directory.people.cancel")}</Button>
            </DialogClose>
            <Button disabled={!newOwner || assigning} onClick={() => startAssign(applyOwner)}>{t("directory.people.ownerApply")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
