"use client";
import { useMemo, useOptimistic, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MoreHorizontal } from "lucide-react";
import { t, type MessageKey } from "@orbit/core/i18n";
import type { Task } from "@orbit/module-crm/service";
import {
  Badge,
  Button,
  DataTable,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  focusRing,
  type DataTableProps,
} from "@orbit/ui";
import { taskHref } from "@/components/crm/task-calendar-data";
import { TaskMenu } from "@/components/crm/task-menu";
import { TaskSearch } from "@/components/crm/task-search";
import { TASK_DEFAULTS, toTaskSearchParams, type TaskView } from "@/components/crm/task-view";
import type { MemberOption } from "@/components/directory/members";
import { useListView } from "@/components/directory/use-list-view";
import { ModuleListPage } from "@/components/module/list-page";
import { PrintedRows } from "@/components/module/print";
import { formatDay } from "@/components/module/record-activity";
import { TaskTabs } from "@/components/crm/task-tabs";
import { useOrgAction } from "@/components/shell/shown-org";
import { useToast } from "@/components/toaster";
import { setTaskDoneAction } from "./actions";
import { loadMoreTasksAction } from "./more-actions";
import { useNewTask } from "./new-task";

type Column = DataTableProps<Task>["columns"][number];
type Owner = TaskView["owner"];

const LIST = "/crm/tasks";
const DATE = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }); // fixed locale and zone: SSR and client must agree
const dash = <span className="text-text-muted">—</span>;
const STATUSES = ["open", "done", "any"] as const;
const DUES = ["any", "overdue", "today", "next7"] as const;

function DoneBox({ task }: { task: Task }) {
  const router = useRouter();
  const toast = useToast();
  const setTaskDone = useOrgAction(setTaskDoneAction);
  const [pending, start] = useTransition();
  // Ticks at once; falls back to the server state when the transition ends (refresh), so a failure unticks it.
  const [checked, setChecked] = useOptimistic(!!task.completedAt);
  return (
    <input
      type="checkbox"
      aria-label={t("crm.task.markDone", { title: task.title })}
      checked={checked}
      disabled={!task.canChange || pending}
      onChange={(e) =>
        start(async () => {
          setChecked(e.target.checked);
          const r = await setTaskDone({ id: task.id, done: e.target.checked });
          if (!r.ok) toast({ title: r.toast ?? t("errors.invalid"), tone: "danger" });
          if (r.ok || !r.orgSwitched) router.refresh();
        })
      }
      className={`size-4 accent-(--accent) ${focusRing}`}
    />
  );
}

export function TasksView(props: {
  view: TaskView;
  items: Task[];
  nextCursor: string | null;
  today: string;
  members: MemberOption[];
  canAssign: boolean;
  canCreate: boolean;
  userId: string;
  openNew: boolean;
  ownerChoices: readonly Owner[];
}) {
  const router = useRouter();
  // `view` is the one asked for while it loads; `props.view` is the one the rows belong to.
  const { view, go, search } = useListView<TaskView>(props.view, TASK_DEFAULTS, (query, replace) => router[replace ? "replace" : "push"](query ? `${LIST}?${query}` : LIST));

  // Extra pages belong to the server page they were loaded after; a refreshed page drops them.
  const [more, setMore] = useState<{ base: Task[]; items: Task[]; cursor: string | null } | null>(null);
  const extra = more && more.base === props.items ? more : null;
  const items = useMemo(() => (extra ? [...props.items, ...extra.items] : props.items), [props.items, extra]);
  const cursor = extra ? extra.cursor : props.nextCursor;

  const toast = useToast();
  const [loading, startLoad] = useTransition();
  const loadMore = () =>
    cursor &&
    startLoad(async () => {
      try {
        const page = await loadMoreTasksAction(props.view, cursor);
        setMore({ base: props.items, items: [...(extra?.items ?? []), ...page.items], cursor: page.nextCursor });
      } catch {
        toast({ title: t("errors.invalid"), tone: "danger" });
      }
    });

  const columns: Column[] = [
    { id: "done", enableSorting: false, header: () => <span className="sr-only">{t("crm.task.done")}</span>, cell: ({ row }) => <DoneBox task={row.original} /> },
    {
      id: "title",
      enableSorting: false,
      header: t("crm.task.field.title"),
      cell: ({ row }) => <span className={`font-medium break-words ${row.original.completedAt ? "text-text-muted line-through" : ""}`}>{row.original.title}</span>,
    },
    {
      id: "due",
      enableSorting: false,
      header: t("crm.task.field.dueDate"),
      cell: ({ row }) => {
        const k = row.original;
        return (
          <span className="flex flex-wrap items-center gap-2">
            <span className={`tabular-nums ${k.overdue ? "text-danger" : ""}`}>{formatDay(k.dueDate)}</span>
            {k.overdue && <Badge tone="danger">{t("crm.task.overdue")}</Badge>}
            {!k.overdue && !k.completedAt && k.dueDate === props.today && <Badge tone="warning">{t("crm.task.dueToday")}</Badge>}
          </span>
        );
      },
    },
    {
      id: "related",
      enableSorting: false,
      header: t("crm.task.field.related"),
      cell: ({ row }) => (
        <Link href={taskHref(row.original)} className={`rounded-(--radius-sm) text-accent hover:underline ${focusRing}`}>
          {row.original.subjectName}
        </Link>
      ),
    },
    { id: "owner", enableSorting: false, header: t("crm.task.field.owner"), cell: ({ row }) => row.original.ownerName ?? dash },
    {
      id: "created",
      enableSorting: false,
      header: t("crm.task.field.created"),
      cell: ({ row }) => <span className="tabular-nums">{DATE.format(new Date(row.original.createdAt))}</span>,
    },
    {
      id: "actions",
      enableSorting: false,
      // `relative` keeps the hidden label inside the table's scroll box; without it the page scrolls sideways on a phone.
      header: () => <span className="relative"><span className="sr-only">{t("members.actions")}</span></span>,
      cell: ({ row }) =>
        row.original.canChange || row.original.canArchive ? (
          <TaskMenu
            task={row.original}
            members={props.members}
            canAssign={props.canAssign}
            today={props.today}
            align="end"
            aria-label={`${t("members.actions")}: ${row.original.title}`}
            className={`orbit-transition inline-flex size-7 items-center justify-center rounded-(--radius-sm) text-text-muted hover:bg-surface-2 hover:text-text ${focusRing}`}
          >
            <MoreHorizontal aria-hidden className="size-4" />
          </TaskMenu>
        ) : null,
    },
  ];

  const activeFilters = (view.owner !== "me" ? 1 : 0) + (view.status !== "open" ? 1 : 0) + (view.due !== "any" ? 1 : 0);

  const filters = (
    <div className="flex flex-col gap-4">
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-sm font-medium text-text">{t("crm.tasks.filter.owner")}</legend>
        {props.ownerChoices.map((o) => (
          <label key={o} className="flex h-8 items-center gap-2 text-sm">
            <input type="radio" name="owner" checked={view.owner === o} onChange={() => go({ ...view, owner: o })} className={`size-4 accent-(--accent) ${focusRing}`} />
            {t(`crm.filter.owner.${o}` as MessageKey)}
          </label>
        ))}
      </fieldset>
      <div className="flex flex-col gap-1">
        <span id="filter-status" className="text-sm font-medium text-text">{t("crm.tasks.filter.status")}</span>
        <Select value={view.status} onValueChange={(v) => go({ ...view, status: v as TaskView["status"] })}>
          <SelectTrigger aria-labelledby="filter-status"><SelectValue /></SelectTrigger>
          <SelectContent>
            {STATUSES.map((s) => (
              <SelectItem key={s} value={s}>{t(`crm.tasks.status.${s}` as MessageKey)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-1">
        <span id="filter-due" className="text-sm font-medium text-text">{t("crm.tasks.filter.due")}</span>
        <Select value={view.due} onValueChange={(v) => go({ ...view, due: v as TaskView["due"] })}>
          <SelectTrigger aria-labelledby="filter-due"><SelectValue /></SelectTrigger>
          <SelectContent>
            {DUES.map((d) => (
              <SelectItem key={d} value={d}>{t(`crm.tasks.due.${d}` as MessageKey)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );

  const qs = toTaskSearchParams(view);
  const newTask = useNewTask({
    canCreate: props.canCreate,
    canAssign: props.canAssign,
    members: props.members,
    userId: props.userId,
    dueDate: props.today,
    openNew: props.openNew,
    closeHref: qs ? `${LIST}?${qs}` : LIST,
  });

  return (
    <div className="flex flex-col gap-4">
      <TaskTabs active="list" view={view} />
      <ModuleListPage title={t("crm.tasks")} primaryAction={newTask.button} search={<TaskSearch search={search} />} filters={filters} activeFilterCount={activeFilters}>
        <DataTable
          caption={t("crm.tasks")}
          columns={columns}
          rows={items}
          getRowId={(row) => row.id}
          total={items.length}
          page={1}
          pageSize={Math.max(items.length, 1)}
          onPageChange={() => {}}
          sort={null}
          onSortChange={() => {}}
          empty={
            activeFilters > 0 || view.q
              ? { title: t("crm.tasks.noMatch") }
              : {
                  title: t("crm.tasks.empty"),
                  ...(props.canCreate && { action: <Button variant="secondary" onClick={newTask.showFromEmpty}>{t("crm.tasks.new")}</Button> }),
                }
          }
          footer={cursor ? <><Button variant="secondary" size="sm" disabled={loading} onClick={loadMore}>{t("directory.loadMore")}</Button><PrintedRows count={items.length} /></> : null}
        />
      </ModuleListPage>
      {newTask.dialog}
    </div>
  );
}
