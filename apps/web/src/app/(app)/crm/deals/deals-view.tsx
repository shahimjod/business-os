"use client";
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, X } from "lucide-react";
import { t, type MessageKey } from "@orbit/core/i18n";
import { Badge, Button, DataTable, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, focusRing, type DataTableProps } from "@orbit/ui";
import { formatAmount } from "@/components/crm/money";
import { CustomFilters } from "@/components/custom-fields/custom-filters";
import type { CustomFields } from "@/components/custom-fields/values";
import type { MemberOption } from "@/components/directory/members";
import { useListView } from "@/components/directory/use-list-view";
import { ModuleListPage } from "@/components/module/list-page";
import { loadMoreDealsAction } from "./actions";
import { NewDealDialog, type DealPipeline } from "./new-deal-dialog";

type Item = {
  id: string;
  name: string;
  amount: bigint;
  currency: string;
  stageName: string;
  companyId: string | null;
  companyName: string | null;
  ownerId: string;
  expectedCloseDate: string | null;
  createdAt: Date;
  archivedAt: Date | null;
};
type Owner = "any" | "me" | "team";
type Status = "any" | "open" | "won" | "lost";
type View = {
  q?: string | undefined;
  owner: Owner;
  status: Status;
  pipeline?: string | undefined;
  stage?: string | undefined;
  company?: string | undefined;
  archived: boolean;
  sort: "name" | "created";
  dir: "asc" | "desc";
  cf?: string[] | undefined;
};
type Column = DataTableProps<Item>["columns"][number];

const LIST = "/crm/deals";
const ANY = "__any";
// fixed locale and zone: SSR and client must agree
const DATE = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });
const dash = <span className="text-text-muted">—</span>;
const STATUSES: readonly Status[] = ["any", "open", "won", "lost"];

export function DealsView(props: {
  view: View;
  defaults: object;
  items: Item[];
  nextCursor: string | null;
  members: MemberOption[];
  pipelines: DealPipeline[];
  currencies: { base: string | null; codes: string[] };
  customFields: CustomFields;
  companyChip: { id: string; name: string } | null;
  canCreate: boolean;
  openNew: boolean;
  ownerChoices: readonly Owner[];
}) {
  const router = useRouter();
  // Optimistic: a second filter change made before the answer builds on the first.
  const { view, go } = useListView<View>(props.view, props.defaults, (query, replace) => router[replace ? "replace" : "push"](query ? `${LIST}?${query}` : LIST));
  // Clear remounts the custom inputs: a refused or unapplied text is not part of the view.
  const [cleared, setCleared] = useState(0);
  const [, startTransition] = useTransition();
  const [creating, setCreating] = useState(props.openNew);
  const [q, setQ] = useState(view.q ?? "");
  // Back/forward changes ?q= without remounting: follow the URL.
  const [seenQ, setSeenQ] = useState(view.q);
  if (seenQ !== view.q) {
    setSeenQ(view.q);
    setQ(view.q ?? "");
  }
  // ?new=1 arrives by client navigation too (the board's "New deal" link).
  const [seenNew, setSeenNew] = useState(props.openNew);
  if (seenNew !== props.openNew) {
    setSeenNew(props.openNew);
    setCreating(props.openNew); // Back removes ?new=1, so it closes the dialog too
  }

  // Extra pages belong to the server page they were loaded after; a refreshed page drops them.
  const [more, setMore] = useState<{ base: Item[]; items: Item[]; cursor: string | null } | null>(null);
  const extra = more && more.base === props.items ? more : null;
  const items = useMemo(() => (extra ? [...props.items, ...extra.items] : props.items), [props.items, extra]);
  const cursor = extra ? extra.cursor : props.nextCursor;
  const ownerNames = new Map(props.members.map((m) => [m.id, m.name]));

  async function loadMore() {
    if (!cursor) return;
    const page = await loadMoreDealsAction(props.view, cursor);
    setMore({ base: props.items, items: [...(extra?.items ?? []), ...page.items], cursor: page.nextCursor });
  }

  const columns: Column[] = [
    {
      id: "name",
      header: t("crm.deal.field.name"),
      accessorFn: (d: Item) => d.name,
      cell: ({ row }) => (
        <span className="flex items-center gap-2">
          <Link href={`${LIST}/${row.original.id}`} className={`rounded-(--radius-sm) font-medium text-accent hover:underline ${focusRing}`}>
            {row.original.name}
          </Link>
          {row.original.archivedAt && <Badge>{t("crm.deal.archived")}</Badge>}
        </span>
      ),
    },
    {
      id: "amount",
      enableSorting: false,
      header: () => <span className="block text-right">{t("crm.deal.field.amount")}</span>,
      cell: ({ row }) => <span className="block text-right tabular-nums">{formatAmount(row.original.amount, row.original.currency)}</span>,
    },
    { id: "stage", enableSorting: false, header: t("crm.deal.field.stage"), cell: ({ row }) => row.original.stageName },
    {
      id: "company",
      enableSorting: false,
      header: t("crm.deal.field.company"),
      cell: ({ row }) =>
        row.original.companyId && row.original.companyName ? (
          <Link href={`/directory/companies/${row.original.companyId}`} className={`rounded-(--radius-sm) text-accent hover:underline ${focusRing}`}>
            {row.original.companyName}
          </Link>
        ) : (
          dash
        ),
    },
    { id: "owner", enableSorting: false, header: t("crm.deal.field.owner"), cell: ({ row }) => ownerNames.get(row.original.ownerId) ?? dash },
    {
      id: "expectedClose",
      enableSorting: false,
      header: t("crm.deal.field.expectedCloseDate"),
      cell: ({ row }) => (row.original.expectedCloseDate ? <span className="tabular-nums">{DATE.format(Date.parse(row.original.expectedCloseDate))}</span> : dash),
    },
    {
      id: "created",
      header: t("crm.deal.field.created"),
      accessorFn: (d: Item) => d.createdAt,
      cell: ({ row }) => <span className="tabular-nums">{DATE.format(new Date(row.original.createdAt))}</span>,
    },
  ];

  const activeFilters =
    (view.owner !== "any" ? 1 : 0) + (view.status !== "any" ? 1 : 0) + (view.stage ? 1 : 0) + (view.archived ? 1 : 0) + (view.company ? 1 : 0) + (view.cf?.length ?? 0);
  const filtered = activeFilters > 0 || !!view.q;
  const many = props.pipelines.length > 1;
  const stageOptions = props.pipelines.flatMap((p) => p.stages.map((s) => ({ id: s.id, label: many ? `${p.name} / ${s.name}` : s.name, pipelineId: p.id })));

  const filters = (
    <div className="flex flex-col gap-4">
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-sm font-medium text-text">{t("crm.filter.owner")}</legend>
        {props.ownerChoices.map((o) => (
          <label key={o} className="flex h-8 items-center gap-2 text-sm">
            <input type="radio" name="owner" checked={view.owner === o} onChange={() => go({ ...view, owner: o })} className={`size-4 accent-(--accent) ${focusRing}`} />
            {t(`crm.filter.owner.${o}` as MessageKey)}
          </label>
        ))}
      </fieldset>
      <div className="flex flex-col gap-1">
        <span id="filter-status" className="text-sm font-medium text-text">{t("crm.filter.status")}</span>
        <Select value={view.status} onValueChange={(v) => go({ ...view, status: v as Status })}>
          <SelectTrigger aria-labelledby="filter-status"><SelectValue /></SelectTrigger>
          <SelectContent>
            {STATUSES.map((s) => (
              <SelectItem key={s} value={s}>{s === "any" ? t("crm.filter.any") : t(`crm.deal.status.${s}` as MessageKey)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-1">
        <span id="filter-stage" className="text-sm font-medium text-text">{t("crm.filter.stage")}</span>
        <Select
          value={view.stage ?? ANY}
          onValueChange={(v) => go({ ...view, stage: v === ANY ? undefined : v, pipeline: v === ANY ? undefined : stageOptions.find((s) => s.id === v)?.pipelineId })}
        >
          <SelectTrigger aria-labelledby="filter-stage"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY}>{t("crm.filter.any")}</SelectItem>
            {stageOptions.map((s) => (
              <SelectItem key={s.id} value={s.id}>{s.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <CustomFilters key={cleared} fields={props.customFields} value={view.cf ?? []} onChange={(cf) => go({ ...view, cf })} />
      <label className="flex h-8 items-center gap-2 text-sm">
        <input type="checkbox" checked={view.archived} onChange={(e) => go({ ...view, archived: e.target.checked })} className={`size-4 accent-(--accent) ${focusRing}`} />
        {t("crm.deals.showArchived")}
      </label>
      <Button variant="ghost" onClick={() => {
          setCleared((n) => n + 1);
          go({ ...view, owner: "any", status: "any", company: undefined, stage: undefined, pipeline: undefined, archived: false, cf: undefined });
        }}>
        {t("crm.deals.clearFilters")}
      </Button>
    </div>
  );

  return (
    <>
      <ModuleListPage
        title={t("crm.deals")}
        primaryAction={
          props.canCreate ? (
            <Button onClick={() => setCreating(true)}>
              <Plus aria-hidden className="size-4" />
              {t("crm.deals.new")}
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
            <Input type="search" aria-label={t("crm.deals.search")} placeholder={t("crm.deals.search")} value={q} onChange={(e) => setQ(e.target.value)} />
          </form>
        }
        filters={filters}
        activeFilterCount={activeFilters}
      >
        {props.companyChip && (
          <div className="mb-3">
            <Badge className="gap-1">
              {props.companyChip.name}
              <button type="button" aria-label={t("crm.deals.removeCompanyFilter")} onClick={() => go({ ...view, company: undefined })} className={`rounded-(--radius-sm) ${focusRing}`}>
                <X aria-hidden className="size-3" />
              </button>
            </Badge>
          </div>
        )}
        <DataTable
          caption={t("crm.deals")}
          columns={columns}
          rows={items}
          getRowId={(row) => row.id}
          total={items.length}
          page={1}
          pageSize={Math.max(items.length, 1)}
          onPageChange={() => {}}
          sort={{ id: view.sort, desc: view.dir === "desc" }}
          onSortChange={(s) => go({ ...view, sort: (s?.id as View["sort"]) ?? "created", dir: s ? (s.desc ? "desc" : "asc") : "desc" })}
          empty={{ title: filtered ? t("crm.deals.noMatch") : t("crm.deals.empty") }}
          footer={cursor ? <Button variant="secondary" size="sm" onClick={loadMore}>{t("crm.deals.loadMore")}</Button> : null}
        />
      </ModuleListPage>
      {props.canCreate && (
        <NewDealDialog
          open={creating}
          onOpenChange={(o) => {
            setCreating(o);
            if (!o && props.openNew) router.replace(LIST); // drop ?new=1 so a refresh does not reopen it
          }}
          pipelines={props.pipelines}
          currencies={props.currencies}
          customFields={props.customFields}
          onCreated={(id) => startTransition(() => router.push(`${LIST}/${id}`))}
        />
      )}
    </>
  );
}
