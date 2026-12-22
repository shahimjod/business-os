import type { BoardCard, MoneyTotal } from "@orbit/module-crm/service";

export type BoardState = {
  columns: { id: string; kind: "open" | "won" | "lost"; count: number; totals: MoneyTotal[]; cards: BoardCard[] }[];
};
type Column = BoardState["columns"][number];

export function findStage(s: BoardState, dealId: string): string | null {
  return s.columns.find((c) => c.cards.some((x) => x.id === dealId))?.id ?? null;
}

/** Adds delta to the currency's total; drops an entry that reaches 0 with no loaded card of that currency left. */
function shift(col: Column, cards: BoardCard[], currency: string, delta: bigint): MoneyTotal[] {
  const totals = col.totals.some((x) => x.currency === currency) ? col.totals : [...col.totals, { currency, amount: 0n }];
  return totals
    .map((x) => (x.currency === currency ? { currency, amount: x.amount + delta } : x))
    .filter((x) => x.amount !== 0n || cards.some((c) => c.currency === x.currency));
}

/** Card goes to the top of toStageId; counts and the card's currency total move with it. Same stage or unknown id -> same object. Never mutates s. */
export function applyMove(s: BoardState, dealId: string, toStageId: string): BoardState {
  const fromId = findStage(s, dealId);
  if (!fromId || fromId === toStageId || !s.columns.some((c) => c.id === toStageId)) return s;
  const card = s.columns.find((c) => c.id === fromId)!.cards.find((x) => x.id === dealId)!;
  return {
    ...s,
    columns: s.columns.map((col) => {
      if (col.id === fromId) {
        const cards = col.cards.filter((x) => x.id !== dealId);
        return { ...col, count: col.count - 1, cards, totals: shift(col, cards, card.currency, -card.amount) };
      }
      if (col.id === toStageId) {
        const cards = [{ ...card, stageId: toStageId }, ...col.cards];
        return { ...col, count: col.count + 1, cards, totals: shift(col, cards, card.currency, card.amount) };
      }
      return col;
    }),
  };
}

/** Rolls back a failed optimistic move: `prev` itself when the board is still `next`, else just this card back to fromStageId. */
export function revertMove(cur: BoardState, next: BoardState, prev: BoardState, dealId: string, fromStageId: string): BoardState {
  return cur === next ? prev : applyMove(cur, dealId, fromStageId);
}
