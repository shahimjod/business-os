"use client";
import { useEffect, useMemo, useRef, useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { Download, Upload } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { t } from "@orbit/core/i18n";
import {
  Badge, Button, DataTable, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Input, focusRing,
  type DataTableProps, type SortState,
} from "@orbit/ui";
import { CustomFieldInputs } from "@/components/custom-fields/custom-field-input";
import { createCustomFields, customFieldErrorKeys, customFieldRefused, unreadableInputs, type CustomFields, type CustomForm } from "@/components/custom-fields/values";
import type { MenuView } from "@/components/module/views-menu";
import { ColumnsMenu } from "@/components/directory/columns-menu";
import { FilterPanel } from "@/components/directory/filter-panel";
import type { MemberOption } from "@/components/directory/members";
import { OwnerSelect } from "@/components/directory/owner-select";
import { toSearchParams } from "@/components/directory/parse-view";
import { useColumns } from "@/components/directory/use-columns";
import { ModuleListPage } from "@/components/module/list-page";
import { useSelection } from "@/components/module/use-selection";
import { tableLabels } from "@/components/settings/table-labels";
import { useToast } from "@/components/toaster";
import {
  bulkArchiveCompaniesAction, bulkRestoreCompaniesAction, bulkSetCompanyOwnerAction, createCompanyAction, loadMoreCompaniesAction,
} from "./actions";
import { hasUnplacedError } from "./[id]/company-form";
import { DirectoryViewsMenu } from "../directory-views-menu";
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
  /** Company fields of the New company form. */
  customFields: CustomFields;
  canCreate: boolean;
  canArchive: boolean;
  canAssign: boolean;
}) {
  const { view } = props;
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const [extra, setExtra] = useState<CompanyRow[]>([]);
  const [cursor, setCursor] = useState(props.nextCursor);
  const [creating, setCreating] = useState(false);
  const [ownerDialog, setOwnerDialog] = useState(false);
  const [loading, startLoad] = useTransition();
  const rows = useMemo(() => [...props.rows, ...extra], [props.rows, extra]);
  const sel = useSelection(useMemo(() => rows.map((r) => r.id), [rows]));
  const cols = useColumns("companies", OPTIONAL, OPTIONAL);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const viewRef = useRef(view);
  const typed = useRef(view.q ?? "");
  useEffect(() => {
    viewRef.current = view;
  });
  const [q, setQ] = useState(view.q ?? "");
  const [seenQ, setSeenQ] = useState(view.q);
  if (seenQ !== view.q) {
    // Back/forward changed ?q=; skip our own debounced echo of what is already typed.
    setSeenQ(view.q);
    if ((view.q ?? "") !== q.trim()) setQ(view.q ?? "");
  }
  useEffect(() => {
    // A URL change that is not our own echo cancels a pending debounce.
    if ((view.q ?? "") !== typed.current.trim()) {
      clearTimeout(timer.current);
      typed.current = view.q ?? "";
    }
  }, [view.q]);
  const [seen, setSeen] = useState(props.rows);
  if (seen !== props.rows) {
    // New server page (filter, sort or refresh): drop the appended rows.
    setSeen(props.rows);
    setExtra([]);
    setCursor(props.nextCursor);
  }

  const go = (next: ListView) => router.replace(`${pathname}?${toSearchParams(next, DEFAULT_VIEW)}`.replace(/\?$/, ""));
  const activeFilters = (view.owner !== "any" ? 1 : 0) + (view.created !== "any" ? 1 : 0) + (view.industry ? 1 : 0) + (view.archived ? 1 : 0);
  const hasQuery = activeFilters > 0 || !!view.q;
  const clear = () => {
    setQ("");
    go({ ...view, q: undefined, owner: "any", created: "any", industry: undefined, archived: false });
  };

  const picked = rows.filter((r) => sel.selected.has(r.id));
  const restoring = picked.length > 0 && picked.every((r) => r.archived);

  function loadMore() {
    if (!cursor) return;
    startLoad(async () => {
      const r = await loadMoreCompaniesAction(view, cursor);
      if (!r.ok) return toast({ title: r.toast ?? t("errors.conflict"), tone: "danger" });
      setExtra((e) => [...e, ...r.data.rows]);
      setCursor(r.data.nextCursor);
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
    const r = await (kind === "archive" ? bulkArchiveCompaniesAction(ids) : bulkRestoreCompaniesAction(ids));
    if (!r.ok) return toast({ title: r.toast ?? t("errors.forbidden"), tone: "danger" });
    sel.clear();
    const inverse = kind === "archive" ? bulkRestoreCompaniesAction : bulkArchiveCompaniesAction;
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
            {row.original.name}
          </Link>
          {row.original.archived && <Badge>{t("directory.archived")}</Badge>}
        </span>
      ),
    },
    ...(cols.visible.has("domain") ? [{ id: "domain", enableSorting: false, header: t("directory.field.domain"), cell: ({ row }) => row.original.domain ?? "" } satisfies Column] : []),
    ...(cols.visible.has("industry") ? [{ id: "industry", enableSorting: false, header: t("directory.field.industry"), cell: ({ row }) => row.original.industry ?? "" } satisfies Column] : []),
    ...(cols.visible.has("owner")
      ? [{ id: "owner", enableSorting: false, header: t("directory.field.owner"), cell: ({ row }) => props.names[row.original.ownerId] ?? t("directory.companies.noOwner") } satisfies Column]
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
      value={q}
      className="w-64"
      onChange={(e) => {
        const v = e.target.value;
        setQ(v);
        typed.current = v;
        clearTimeout(timer.current);
        timer.current = setTimeout(() => go({ ...viewRef.current, q: v.trim() || undefined }), 300);
      }}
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
            {/* A plain anchor: a Link would prefetch the route, and every request writes an audit entry. */}
            <Button variant="secondary" asChild>
              <a href={`/directory/companies/export?${toSearchParams(view, DEFAULT_VIEW)}`} download>
                <Download aria-hidden="true" className="size-4" />
                {t("directory.export")}
              </a>
            </Button>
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
        filters={<FilterPanel view={view} ownerOptions={props.ownerOptions} industries={props.industries} onChange={go} />}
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
            </>
          ),
        }}
      >
        <DataTable
          caption={t("directory.companies.table")}
          columns={columns}
          rows={rows}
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
          footer={cursor ? <Button variant="secondary" disabled={loading} onClick={loadMore}>{t("directory.loadMore")}</Button> : null}
        />
      </ModuleListPage>

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent closeLabel={t("common.close")} className={props.customFields.defs.length ? "max-h-[calc(100dvh-2rem)] overflow-y-auto" : undefined}>
          {creating && (
            <NewCompanyForm
              customFields={props.customFields}
              members={props.members}
              me={props.me}
              canAssign={props.canAssign}
              onDone={(ownerError) => {
                setCreating(false);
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
                const r = await bulkSetCompanyOwnerAction([...sel.selected], ownerId);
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
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value }));

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const unreadable = unreadableInputs(e.currentTarget);
    if (unreadable) return setErrors(unreadable);
    start(async () => {
      const r = await createCompanyAction({ ...f, customFields: createCustomFields(props.customFields, custom), ownerId: props.canAssign ? owner : null });
      if (r.ok) return props.onDone(r.data.ownerError);
      setErrors(r.fieldErrors ?? {});
      if (customFieldRefused(r.fieldErrors)) router.refresh();
      const placed = [...Object.keys(f), ...customFieldErrorKeys(props.customFields)];
      if (r.toast || hasUnplacedError(r.fieldErrors, placed)) toast({ title: r.toast ?? t("errors.invalid"), tone: "danger" });
    });
  }

  const field = (k: keyof typeof f, label: string, extra?: { required?: boolean }) => (
    <FormField label={label} error={errors[k]}>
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
      {field("domain", t("directory.field.domain"))}
      {field("website", t("directory.field.website"))}
      {field("phone", t("directory.field.phone"))}
      {field("industry", t("directory.field.industry"))}
      {props.canAssign && <OwnerSelect options={props.members} value={owner} onChange={setOwner} label={t("directory.field.owner")} />}
      <CustomFieldInputs fields={props.customFields} form={custom} errors={errors} onChange={setCustom} />
      <DialogFooter>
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
        <Button type="submit" disabled={pending || !owner}>{t("common.save")}</Button>
      </DialogFooter>
    </form>
  );
}
