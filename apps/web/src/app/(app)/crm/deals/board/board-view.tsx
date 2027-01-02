"use client";
import { useEffect, useRef, useState, type DragEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MoreHorizontal } from "lucide-react";
import { t } from "@orbit/core/i18n";
import { isPastDue, type CreateLinks } from "@/components/crm/link-options";
import { formatAmount, formatTotals } from "@/components/crm/money";
import type { CustomFields } from "@/components/custom-fields/values";
import { toSearchParams } from "@/components/directory/parse-view";
import { useListView } from "@/components/directory/use-list-view";
import type { Board, BoardCard } from "@orbit/module-crm/service";
import {
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  cn,
  focusRing,
} from "@orbit/ui";
import { applyMove, findStage, revertMove, type BoardState } from "@/components/crm/board-state";
import { useOrgAction } from "@/components/shell/shown-org";
import { useToast } from "@/components/toaster";
import { useReturnFocus } from "@/components/use-return-focus";
import { NewDealDialog, type DealPipeline } from "../new-deal-dialog";
import { moveDealAction } from "./actions";
import { BoardFilters } from "./board-filters";
import { LostReasonDialog } from "./lost-reason-dialog";

const dateFmt = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

const withReason = (s: BoardState, id: string, lostReason: string | null | undefined): BoardState => ({
  ...s,
  columns: s.columns.map((c) => ({ ...c, cards: c.cards.map((card) => (card.id === id ? { ...card, lostReason } : card)) })),
});

/** What the board's URL holds. */
type View = { q?: string | undefined; pipeline?: string | undefined; cf?: string[] | undefined };

type NewDeal = { pipelines: DealPipeline[]; currencies: { base: string | null; codes: string[] }; canCreateLinks: CreateLinks };

/** `newDeal`: what the New deal dialog needs; absent without the right to create. */
export function BoardView({ board, newDeal, fields, pipeline, cf }: { board: Board; newDeal?: NewDeal; fields: CustomFields; pipeline: string | undefined; cf: string[] | undefined }) {
  const router = useRouter();
  // One view for the pipeline switch and the filters: a change made while another loads builds on it.
  const { view, go } = useListView<View>({ pipeline, cf }, {}, (query) => router.push(query ? `/crm/deals/board?${query}` : "/crm/deals/board"));
  const filterQuery = toSearchParams({ cf: view.cf }, {});
  const toast = useToast();
  const [state, setState] = useState<BoardState>(board);
  const [synced, setSynced] = useState(board);
  const [over, setOver] = useState<string | null>(null);
  const [lostMove, setLostMove] = useState<{ id: string; to: string } | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const moveDeal = useOrgAction(moveDealAction);
  const focus = useReturnFocus();
  const [creating, setCreating] = useState(false);
  const [opened, setOpened] = useState(0); // the key: each opening starts with an empty form

  // Fresh server data (router.refresh, pipeline switch) replaces the local board.
  if (board !== synced) {
    setSynced(board);
    setState(board);
  }

  const stageName = (id: string) => board.columns.find((c) => c.id === id)?.name ?? "";

  // The board as the server last reported it, and each card's newest move.
  const server = useRef<BoardState>(board);
  useEffect(() => {
    server.current = board;
  }, [board]);
  const latest = useRef(new Map<string, symbol>());

  async function commit(id: string, to: string, lostReason: string | undefined) {
    const from = findStage(state, id);
    if (!from) return;
    const prev = state;
    const moved = applyMove(prev, id, to);
    if (moved === prev) return;
    const deal = prev.columns.flatMap((c) => c.cards).find((c) => c.id === id)!;
    // The card carries its reason at once: a second move before the reload must show this one.
    const toLost = prev.columns.find((c) => c.id === to)?.kind === "lost";
    const next = withReason(moved, id, toLost ? (lostReason ?? deal.lostReason) || null : null);
    setState(next);
    const token = Symbol();
    latest.current.set(id, token);
    // Keyboard moves keep focus on the moved card's menu trigger once it re-renders in its new column.
    requestAnimationFrame(() => document.getElementById(`move-${id}`)?.focus());
    // null: the action threw (no connection, server error), so there is no answer to reload from.
    const r = await moveDeal({ id, toStageId: to, expectedStageId: from, lostReason }).catch(() => null);
    if (!r?.ok) {
      // A newer move of this card is still pending and settles it.
      if (latest.current.get(id) === token) {
        if (r) setState((cur) => withReason(revertMove(cur, next, prev, id, from), id, deal.lostReason));
        else {
          const known = server.current;
          const stage = findStage(known, id);
          const reason = known.columns.flatMap((c) => c.cards).find((c) => c.id === id)?.lostReason;
          if (stage) setState((cur) => withReason(applyMove(cur, id, stage), id, reason));
        }
      }
      toast({ title: r?.toast ?? t("errors.stage_changed"), tone: "danger", action: { label: t("crm.board.refresh"), onClick: () => router.refresh() } });
      // Not without an answer: offline, a refresh replaces the page with the browser's error page.
      if (r && !r.orgSwitched) router.refresh();
      return;
    }
    server.current = withReason(applyMove(server.current, id, to), id, next.columns.flatMap((c) => c.cards).find((c) => c.id === id)?.lostReason);
    setAnnouncement(t("crm.board.moved", { deal: deal.name, stage: stageName(to) }));
    router.refresh();
  }

  function move(id: string, to: string) {
    const from = findStage(state, id);
    if (!from || from === to) return; // a foreign drag payload or a drop on its own column
    if (!state.columns.find((c) => c.id === from)?.cards.find((c) => c.id === id)?.canChange) return;
    if (state.columns.find((c) => c.id === to)?.kind === "lost") setLostMove({ id, to });
    else void commit(id, to, undefined);
  }

  function onDrop(e: DragEvent, stageId: string) {
    e.preventDefault();
    setOver(null);
    const id = e.dataTransfer.getData("text/plain");
    if (id) move(id, stageId);
  }

  return (
    <div className="flex flex-col gap-4">
      <BoardFilters fields={fields} value={view.cf} onChange={(next) => go({ ...view, cf: next })} />
      <div className="flex flex-wrap items-center gap-2">
        {board.pipelines.length > 1 && (
          <Select value={view.pipeline ?? board.pipeline.id} onValueChange={(v) => go({ ...view, pipeline: v })}>
            <SelectTrigger aria-label={t("crm.board.pipeline")} className="w-56">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {board.pipelines.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {newDeal && (
          <Button
            className="ml-auto"
            onClick={() => {
              focus.remember();
              setOpened(opened + 1);
              setCreating(true);
            }}
          >
            {t("crm.deals.new")}
          </Button>
        )}
      </div>

      {/* Focusable so keyboard users can scroll the columns sideways (axe scrollable-region-focusable). */}
      <div
        role="region"
        aria-label={t("crm.board.columns")}
        tabIndex={0}
        className="flex items-start gap-4 overflow-x-auto pb-2 print:flex-wrap print:overflow-visible focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
      >
        {board.columns.map((stage) => {
          const col = state.columns.find((c) => c.id === stage.id) ?? stage;
          const headingId = `stage-${stage.id}`;
          return (
            <section
              key={stage.id}
              aria-labelledby={headingId}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                setOver(stage.id);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
              }}
              onDrop={(e) => onDrop(e, stage.id)}
              className={cn(
                "orbit-transition flex w-72 shrink-0 flex-col gap-2 rounded-(--radius-md) border-2 border-transparent bg-surface-2 p-2",
                over === stage.id && "border-accent",
              )}
            >
              <header className="flex flex-col gap-0.5 px-1">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 id={headingId} className="truncate text-sm font-medium text-text">
                    {stage.name}
                  </h2>
                  <span className="text-xs tabular-nums text-text-muted">{t("crm.board.count", { count: col.count })}</span>
                </div>
                {col.totals.length > 0 && (
                  <p className="text-xs tabular-nums text-text-muted">
                    <span className="sr-only">{t("crm.board.totals")}: </span>
                    {formatTotals(col.totals)}
                  </p>
                )}
              </header>
              <ul className="flex flex-col gap-2">
                {col.cards.map((card) => (
                  <li key={card.id}>
                    <DealCard card={card} pastDue={isPastDue(card.expectedCloseDate, col.kind === "open", board.today)} stages={board.columns.filter((s) => s.id !== col.id)} onMove={(to) => move(card.id, to)} />
                  </li>
                ))}
              </ul>
              {col.count > col.cards.length && (
                <p className="flex items-center justify-between gap-2 px-1 text-xs text-text-muted">
                  <span className="tabular-nums">{t("crm.board.showing", { shown: col.cards.length, total: col.count })}</span>
                  <Link href={`/crm/deals?stage=${stage.id}${filterQuery && `&${filterQuery}`}`} className={`rounded-(--radius-sm) text-sm text-accent-text hover:underline ${focusRing}`}>
                    {t("crm.board.viewAll")}
                  </Link>
                </p>
              )}
            </section>
          );
        })}
      </div>

      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>

      {newDeal && (
        <NewDealDialog
          key={opened}
          open={creating}
          onOpenChange={setCreating}
          onCloseAutoFocus={focus.onCloseAutoFocus}
          pipelines={newDeal.pipelines}
          currencies={newDeal.currencies}
          today={board.today}
          canCreateLinks={newDeal.canCreateLinks}
          customFields={fields}
          pipelineId={board.pipeline.id}
          // Stays on the board, filters kept; a filter can hide the new card, so say it was made.
          onCreated={() => {
            toast({ title: t("crm.deals.created") });
            router.refresh();
          }}
        />
      )}
      <LostReasonDialog
        open={lostMove !== null}
        saved={state.columns.flatMap((c) => (c.kind === "lost" ? c.cards : [])).find((c) => c.id === lostMove?.id)?.lostReason ?? undefined}
        onCancel={() => setLostMove(null)}
        onConfirm={(reason) => {
          const m = lostMove;
          setLostMove(null);
          if (m) void commit(m.id, m.to, reason);
        }}
      />
    </div>
  );
}

function DealCard({ card, pastDue, stages, onMove }: { card: BoardCard; pastDue: boolean; stages: { id: string; name: string }[]; onMove(to: string): void }) {
  return (
    <article
      draggable={card.canChange}
      onDragStart={(e) => {
        // The name link is natively draggable even when the card is not.
        if (!card.canChange) {
          e.preventDefault();
          return;
        }
        e.dataTransfer.setData("text/plain", card.id);
        e.dataTransfer.effectAllowed = "move";
      }}
      className={cn("flex flex-col gap-1 rounded-(--radius-md) border border-border bg-surface-1 p-3 text-sm", card.canChange && "cursor-grab")}
    >
      <div className="flex items-start justify-between gap-2">
        <Link href={`/crm/deals/${card.id}`} className={`min-w-0 truncate rounded-(--radius-sm) font-medium text-text hover:underline ${focusRing}`}>
          {card.name}
        </Link>
        {card.canChange && (
          // Non-modal: the lost-reason dialog can open from an item without a stuck pointer-events lock.
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger
              id={`move-${card.id}`}
              aria-label={`${t("crm.board.moveTo")} ${card.name}`}
              className={`orbit-transition -m-1 inline-flex size-6 shrink-0 items-center justify-center rounded-(--radius-sm) text-text-muted hover:bg-surface-2 hover:text-text ${focusRing}`}
            >
              <MoreHorizontal aria-hidden className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {stages.map((s) => (
                <DropdownMenuItem key={s.id} onSelect={() => onMove(s.id)}>
                  {s.name}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <span className="tabular-nums text-text">{formatAmount(card.amount, card.currency)}</span>
      {card.companyName && <span className="truncate text-text-muted">{card.companyName}</span>}
      {card.expectedCloseDate && (
        <span className="flex flex-wrap items-center gap-2 tabular-nums text-xs text-text-muted">
          {dateFmt.format(new Date(card.expectedCloseDate))}
          {pastDue && <Badge tone="warning">{t("crm.deal.pastDue")}</Badge>}
        </span>
      )}
    </article>
  );
}
