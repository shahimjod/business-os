"use client";
import { useEffect, useMemo, useRef, useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { Upload } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { t } from "@orbit/core/i18n";
import {
  Badge, Button, DataTable, Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Input, focusRing,
  type DataTableProps, type SortState,
} from "@orbit/ui";
import { CustomFieldInputs } from "@/components/custom-fields/custom-field-input";
import { createCustomFields, customFieldErrorKeys, customFieldRefused, unreadableInputs, type CustomFields, type CustomForm } from "@/components/custom-fields/values";
import type { MenuView } from "@/components/module/views-menu";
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
import { ModuleListPage } from "@/components/module/list-page";
import { PrintedRows } from "@/components/module/print";
import { useSelection } from "@/components/module/use-selection";
import { tableLabels } from "@/components/settings/table-labels";
import { useOrgAction } from "@/components/shell/shown-org";
import { useToast } from "@/components/toaster";
import {
  bulkArchiveCompaniesAction, bulkRestoreCompaniesAction, bulkSetCompanyOwnerAction, createCompanyAction, loadMoreCompaniesAction,
} from "./actions";
import { hasUnplacedError } from "./[id]/company-form";
import { DirectoryViewsMenu } from "../directory-views-menu";
import { ExportButton } from "../export-button";
import type { CompanyRow, ListView } from "./rows";

const OPTIONAL = ["domain", "industry", "owner", "created"] as const;
const DEFAULT_VIEW = { owner: "any", created: "any", archived: false, sort: "name", dir: "asc" };
type Column = DataTableProps<CompanyRow>["columns"][number];
const fmt = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

export function CompaniesView(props: {
  title: string;
  view: ListView;
  savedViews: MenuView[];
  canShareViews: boolean;
  viewsScope: string;
  rows: CompanyRow[];
  nextCursor: string | null;
  industries: string[];
  members: MemberOption[];
  /** Owner id to name, built on the server. */
  names: Record<string, string>;
  me: string | null;
  ownerOptions: readonly ("any" | "me" | "team")[];
  /** Company fields of the filter panel and the New company form. */
  customFields: CustomFields;
  fieldFilters: FieldFilterOptions;
  canCreate: boolean;
  /** Open the New company dialog. */
  openNew: boolean;
  canArchive: boolean;
  canAssign: boolean;
  canMerge: boolean;
  /** Organization time zone, for the creation times in the merge dialog. */
  timeZone: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const listUrl = (query: string) => (query ? `${pathname}?${query}` : pathname);
  // `view` is the one asked for while it loads; `props.view` is the one the rows belong to.
  const { view, go, search: box } = useListView(props.view, DEFAULT_VIEW, (query) => router.replace(listUrl(query)));
  const toast = useToast();
  // Extra rows belong to the server page they were loaded after; a new filter, sort or refresh drops them.
  const [more, setMore] = useState<{ base: CompanyRow[]; rows: CompanyRow[]; cursor: string | null } | null>(null);
  const extra = more && more.base === props.rows ? more : null;
  const cursor = extra ? extra.cursor : props.nextCursor;
  // ?new=1 (Ctrl+K) arrives by client navigation too.
  const [creating, setCreating] = useState(props.openNew);
  const [seenNew, setSeenNew] = useState(props.openNew);
  if (seenNew !== props.openNew) {
    setSeenNew(props.openNew);
    if (props.openNew) setCreating(true);
  }
  const loadMoreCompanies = useOrgAction(loadMoreCompaniesAction);
  const bulkArchiveCompanies = useOrgAction(bulkArchiveCompaniesAction);
  const bulkRestoreCompanies = useOrgAction(bulkRestoreCompaniesAction);
  const bulkSetCompanyOwner = useOrgAction(bulkSetCompanyOwnerAction);
  const [ownerDialog, setOwnerDialog] = useState(false);
  const [loading, startLoad] = useTransition();
  const rows = useMemo(() => (extra ? [...props.rows, ...extra.rows] : props.rows), [props.rows, extra]);
  const sel = useSelection(useMemo(() => rows.map((r) => r.id), [rows]));
  const cols = useColumns("companies", OPTIONAL, OPTIONAL);
  const activeFilters = (view.owner !== "any" ? 1 : 0) + (view.created !== "any" ? 1 : 0) + (view.industry ? 1 : 0) + (view.archived ? 1 : 0) + (view.cf?.length ?? 0) + (view.f?.length ?? 0);
  const hasQuery = activeFilters > 0 || !!view.q;
  // Drops ?new=1, so that reload and Back do not reopen the dialog.
  const closeNew = () => {
    setCreating(false);
    if (props.openNew) router.replace(listUrl(toSearchParams(view, DEFAULT_VIEW)));
  };
  const [cleared, setCleared] = useState(0);
  const clear = () => {
    setCleared((n) => n + 1);
    box.reset();
    go({ ...view, q: undefined, owner: "any", created: "any", industry: undefined, archived: false, cf: undefined, f: undefined });
  };

  const picked = rows.filter((r) => sel.selected.has(r.id));
  const restoring = picked.length > 0 && picked.every((r) => r.archived);

  // "Load more" leaves with the last page: the first new row takes the focus it had.
  const landing = useRef<string | null>(null);
  useEffect(() => {
    if (landing.current && document.activeElement === document.body) document.querySelector<HTMLElement>(`a[href="/directory/companies/${landing.current}"]`)?.focus();
    landing.current = null;
  }, [more]);

  function loadMore() {
    if (!cursor || loading) return;
    startLoad(async () => {
      const r = await loadMoreCompanies(props.view, cursor);
      if (!r.ok) return toast({ title: r.toast ?? t("errors.conflict"), tone: "danger" });
      landing.current = r.data.nextCursor ? null : (r.data.rows[0]?.id ?? null);
      setMore({ base: props.rows, rows: [...(extra?.rows ?? []), ...r.data.rows], cursor: r.data.nextCursor });
    });
  }

  function report(r: { changed: string[]; skipped: number }, key: "archived" | "restored" | "owner", undo?: () => Promise<void>) {
    const summary =
      key === "archived"
        ? t("directory.archivedCount", { count: r.changed.length })
        : key === "restored"
          ? t("directory.companies.restoredCount", { count: r.changed.length })
          : t("directory.changedOwnerCount", { count: r.changed.length });
    const title = r.skipped > 0 ? t("directory.companies.withSkipped", { summary, skipped: t("directory.skippedCount", { count: r.skipped }) }) : summary;
    toast({ title, ...(undo && r.changed.length ? { action: { label: t("directory.undo"), onClick: () => void undo() } } : {}) });
  }

  async function bulk(kind: "archive" | "restore") {
    const ids = [...sel.selected];
    const r = await (kind === "archive" ? bulkArchiveCompanies(ids) : bulkRestoreCompanies(ids));
    if (!r.ok) return toast({ title: r.toast ?? t("errors.forbidden"), tone: "danger" });
    sel.clear();
    const inverse = kind === "archive" ? bulkRestoreCompanies : bulkArchiveCompanies;
    report(r.data, kind === "archive" ? "archived" : "restored", async () => {
      const u = await inverse(r.data.changed);
      if (!u.ok) return toast({ title: u.toast ?? t("errors.conflict"), tone: "danger" });
      router.refresh();
    });
    router.refresh();
  }

  const columns: Column[] = [
    {
      id: "select",
      enableSorting: false,
      header: () => (
        <input
          type="checkbox"
          aria-label={t("directory.companies.selectAll")}
          checked={rows.length > 0 && rows.slice(0, 100).every((r) => sel.selected.has(r.id))}
          onChange={sel.toggleAll}
          className={`size-4 accent-(--accent) ${focusRing}`}
        />
      ),
      cell: ({ row }) => (
        <input
          type="checkbox"
          aria-label={t("directory.companies.selectRow", { name: row.original.name })}
          checked={sel.selected.has(row.original.id)}
          disabled={sel.isDisabled(row.original.id)}
          onChange={() => sel.toggle(row.original.id)}
          className={`size-4 accent-(--accent) ${focusRing}`}
        />
      ),
    },
    {
      id: "name",
      accessorFn: (r) => r.name,
      header: t("directory.field.name"),
      cell: ({ row }) => (
        <span className="flex items-center gap-2">
          <Link href={`/directory/companies/${row.original.id}`} className={`orbit-transition rounded-(--radius-sm) font-medium hover:underline ${focusRing}`}>
            <CellText text={row.original.name} />
          </Link>
          {row.original.archived && <Badge>{t("directory.archived")}</Badge>}
        </span>
      ),
    },
    ...(cols.visible.has("domain") ? [{ id: "domain", enableSorting: false, header: t("directory.field.domain"), cell: ({ row }) => <CellText text={row.original.domain ?? ""} /> } satisfies Column] : []),
    ...(cols.visible.has("industry") ? [{ id: "industry", enableSorting: false, header: t("directory.field.industry"), cell: ({ row }) => <CellText text={row.original.industry ?? ""} /> } satisfies Column] : []),
    ...(cols.visible.has("owner")
      ? [{ id: "owner", enableSorting: false, header: t("directory.field.owner"), cell: ({ row }) => <CellText text={props.names[row.original.ownerId] ?? t("directory.companies.noOwner")} /> } satisfies Column]
      : []),
    ...(cols.visible.has("created")
      ? [{
          id: "created",
          accessorFn: (r: CompanyRow) => r.createdAt,
          header: t("directory.field.created"),
          cell: ({ row }) => <span className="tabular-nums">{fmt.format(new Date(row.original.createdAt))}</span>,
        } satisfies Column]
      : []),
  ];

  const sort: SortState = { id: view.sort, desc: view.dir === "desc" };
  const onSort = (s: SortState) => go({ ...view, sort: (s?.id as ListView["sort"] | undefined) ?? "name", dir: s?.desc ? "desc" : "asc" });

  const search = (
    <Input
      type="search"
      aria-label={t("directory.searchPlaceholder")}
      placeholder={t("directory.searchPlaceholder")}
      value={box.q}
      className="w-64"
      onChange={(e) => box.onType(e.target.value)}
      onBlur={box.submit}
    />
  );

  return (
    <>
      <ModuleListPage
        title={props.title}
        secondaryActions={
          <>
            {props.canCreate ? (
              <Button variant="secondary" asChild>
                <Link href="/directory/import/companies">
                  <Upload aria-hidden className="size-4" />
                  {t("directory.import")}
                </Link>
              </Button>
            ) : null}
            <Button variant="secondary" asChild>
              <Link href="/directory/companies/duplicates">{t("directory.duplicates.find")}</Link>
            </Button>
            <ExportButton list={`/directory/companies/export?${toSearchParams(view, DEFAULT_VIEW)}`} />
          </>
        }
        primaryAction={props.canCreate ? <Button onClick={() => setCreating(true)}>{t("directory.newCompany")}</Button> : undefined}
        viewsMenu={<DirectoryViewsMenu module="companies" views={props.savedViews} currentQuery={toSearchParams(view, DEFAULT_VIEW)} canShare={props.canShareViews} scope={props.viewsScope} />}
        search={search}
        columnsMenu={
          <ColumnsMenu
            columns={OPTIONAL.map((key) => ({ key, label: t(`directory.field.${key}`) }))}
            visible={cols.visible}
            onToggle={cols.toggle}
          />
        }
        filters={<FilterPanel resetKey={cleared} view={view} ownerOptions={props.ownerOptions} industries={props.industries} customFields={props.customFields} fieldFilters={props.fieldFilters} onChange={go} />}
        activeFilterCount={activeFilters}
        selection={{
          count: sel.selected.size,
          onClear: sel.clear,
          actions: (
            <>
              {props.canArchive &&
                (restoring ? (
                  <Button variant="secondary" onClick={() => void bulk("restore")}>{t("directory.restore")}</Button>
                ) : (
                  <Button variant="secondary" onClick={() => void bulk("archive")}>{t("directory.archive")}</Button>
                ))}
              {props.canAssign && picked.length > 0 && picked.every((r) => r.canChange) && (
                <Button variant="secondary" onClick={() => setOwnerDialog(true)}>{t("directory.changeOwner")}</Button>
              )}
              <ExportButton label={t("directory.exportSelected")} list={`/directory/companies/export?${toSearchParams({ archived: props.view.archived, sort: props.view.sort, dir: props.view.dir, ids: [...sel.selected] }, DEFAULT_VIEW)}`} />
              {props.canMerge && picked.length === 2 && picked.every((r) => !r.archived) && (
                <MergeDialog
                  kind="company"
                  records={picked.map((r) => ({ id: r.id, name: r.name, details: [r.domain, props.names[r.ownerId], createdDetail(r.createdAt, props.timeZone)] }))}
                  trigger={<Button variant="secondary">{t("directory.merge.action")}</Button>}
                  onMerged={sel.clear}
                />
              )}
            </>
          ),
        }}
      >
        <FilterChips view={view} customFields={props.customFields} onChange={go} />
        <DataTable
          caption={t("directory.companies.table")}
          columns={columns}
          rows={rows}
          getRowId={(row) => row.id}
          total={rows.length}
          page={1}
          pageSize={Math.max(rows.length, 1)}
          onPageChange={() => {}}
          sort={sort}
          onSortChange={onSort}
          labels={tableLabels}
          empty={{
            title: hasQuery ? t("directory.companies.noMatches") : t("directory.companies.empty"),
            description: hasQuery ? undefined : t("directory.companies.emptyBody"),
            action: hasQuery ? <Button variant="secondary" onClick={clear}>{t("directory.filter.clear")}</Button> : undefined,
          }}
          footer={cursor ? <><Button variant="secondary" aria-disabled={loading || undefined} className="aria-disabled:opacity-50" onClick={loadMore}>{t("directory.loadMore")}</Button><PrintedRows count={rows.length} /></> : null}
        />
      </ModuleListPage>

      <Dialog open={creating} onOpenChange={(o) => (o ? setCreating(true) : closeNew())}>
        <DialogContent closeLabel={t("common.close")} className={props.customFields.defs.length ? "max-h-[calc(100dvh-2rem)] overflow-y-auto" : undefined}>
          {creating && (
            <NewCompanyForm
              customFields={props.customFields}
              members={props.members}
              me={props.me}
              canAssign={props.canAssign}
              onDone={(ownerError) => {
                closeNew();
                toast({ title: t("directory.companies.created") });
                if (ownerError) toast({ title: ownerError, tone: "danger" });
                router.refresh();
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={ownerDialog} onOpenChange={setOwnerDialog}>
        <DialogContent closeLabel={t("common.close")}>
          {ownerDialog && (
            <OwnerForm
              members={props.members}
              onSubmit={async (ownerId) => {
                const r = await bulkSetCompanyOwner([...sel.selected], ownerId);
                if (!r.ok) return toast({ title: r.toast ?? t("errors.forbidden"), tone: "danger" });
                setOwnerDialog(false);
                sel.clear();
                report(r.data, "owner");
                router.refresh();
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function NewCompanyForm(props: { customFields: CustomFields; members: MemberOption[]; me: string | null; canAssign: boolean; onDone(ownerError?: string): void }) {
  const [f, setF] = useState({ name: "", domain: "", website: "", phone: "", industry: "" });
  const [custom, setCustom] = useState<CustomForm>({});
  const [owner, setOwner] = useState<string | null>(props.me);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const router = useRouter();
  const toast = useToast();
  const createCompany = useOrgAction(createCompanyAction);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value }));

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const unreadable = unreadableInputs(e.currentTarget);
    if (unreadable) return setErrors(unreadable);
    start(async () => {
      const r = await createCompany({ ...f, customFields: createCustomFields(props.customFields, custom), ownerId: props.canAssign ? owner : null });
      if (r.ok) return props.onDone(r.data.ownerError);
      setErrors(r.fieldErrors ?? {});
      if (customFieldRefused(r.fieldErrors)) router.refresh();
      const placed = [...Object.keys(f), ...customFieldErrorKeys(props.customFields)];
      if (r.toast || hasUnplacedError(r.fieldErrors, placed)) toast({ title: r.toast ?? t("errors.invalid"), tone: "danger" });
    });
  }

  const field = (k: keyof typeof f, label: string, extra?: { required?: boolean; hint?: string }) => (
    <FormField label={extra?.required ? t("directory.field.requiredMark", { field: label }) : label} hint={extra?.hint} error={errors[k]}>
      {(p) => <Input {...p} value={f[k]} onChange={set(k)} required={extra?.required} aria-required={extra?.required} />}
    </FormField>
  );
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <DialogHeader>
        <DialogTitle>{t("directory.newCompany")}</DialogTitle>
        <DialogDescription className="sr-only">{t("directory.newCompany")}</DialogDescription>
      </DialogHeader>
      {field("name", t("directory.field.name"), { required: true })}
      {field("domain", t("directory.field.domain"), { hint: t("directory.field.domainHint") })}
      {field("website", t("directory.field.website"))}
      {field("phone", t("directory.field.phone"))}
      {field("industry", t("directory.field.industry"))}
      {props.canAssign && <OwnerSelect options={props.members} value={owner} onChange={setOwner} label={t("directory.field.owner")} />}
      <CustomFieldInputs fields={props.customFields} form={custom} errors={errors} onChange={setCustom} />
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="secondary" disabled={pending}>{t("common.cancel")}</Button>
        </DialogClose>
        <Button type="submit" disabled={pending}>{t("common.save")}</Button>
      </DialogFooter>
    </form>
  );
}

function OwnerForm(props: { members: MemberOption[]; onSubmit(ownerId: string): Promise<void> }) {
  const [owner, setOwner] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (owner) start(() => props.onSubmit(owner));
      }}
      className="flex flex-col gap-3"
    >
      <DialogHeader>
        <DialogTitle>{t("directory.changeOwner")}</DialogTitle>
        <DialogDescription className="sr-only">{t("directory.changeOwner")}</DialogDescription>
      </DialogHeader>
      <OwnerSelect options={props.members} value={owner} onChange={setOwner} label={t("directory.field.owner")} />
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="secondary" disabled={pending}>{t("common.cancel")}</Button>
        </DialogClose>
        <Button type="submit" disabled={pending || !owner}>{t("common.save")}</Button>
      </DialogFooter>
    </form>
  );
}
