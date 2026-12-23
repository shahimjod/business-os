import { describe, expect, it } from "vitest";
import { applyMove, findStage, revertMove, type BoardState } from "./board-state";

const card = (id: string, stageId: string, amount: bigint, currency = "USD") => ({
  id,
  name: `Deal ${id}`,
  amount,
  currency,
  ownerId: "u1",
  companyId: null,
  companyName: null,
  expectedCloseDate: null,
  stageId,
  canChange: true,
});

const board = (): BoardState => ({
  columns: [
    {
      id: "lead",
      kind: "open",
      count: 2,
      totals: [{ currency: "USD", amount: 300n }],
      cards: [card("a", "lead", 100n), card("b", "lead", 200n)],
    },
    {
      id: "won",
      kind: "won",
      count: 1,
      totals: [{ currency: "EUR", amount: 50n }],
      cards: [card("c", "won", 50n, "EUR")],
    },
    { id: "lost", kind: "lost", count: 0, totals: [], cards: [] },
  ],
});

const col = (s: BoardState, id: string) => s.columns.find((c) => c.id === id)!;

describe("board-state", () => {
  it("applyMove puts the card at the top of the target column", () => {
    const s = applyMove(board(), "b", "won");
    expect(col(s, "won").cards.map((c) => c.id)).toEqual(["b", "c"]);
    expect(col(s, "won").cards[0]!.stageId).toBe("won");
    expect(col(s, "lead").cards.map((c) => c.id)).toEqual(["a"]);
    expect(findStage(s, "b")).toBe("won");
  });

  it("applyMove updates both counts", () => {
    const s = applyMove(board(), "a", "won");
    expect(col(s, "lead").count).toBe(1);
    expect(col(s, "won").count).toBe(2);
  });

  it("applyMove moves the amount between per-currency totals", () => {
    const s = applyMove(board(), "a", "won");
    expect(col(s, "lead").totals).toEqual([{ currency: "USD", amount: 200n }]);
    expect(col(s, "won").totals).toEqual([
      { currency: "EUR", amount: 50n },
      { currency: "USD", amount: 100n },
    ]);
    // The last USD card leaves Lead: the zero USD entry is removed.
    const t = applyMove(s, "b", "lost");
    expect(col(t, "lead").totals).toEqual([]);
    expect(col(t, "lost").totals).toEqual([{ currency: "USD", amount: 200n }]);
  });

  it("applyMove sums large amounts exactly", () => {
    const max = 10n ** 15n - 1n;
    const s: BoardState = {
      columns: [
        { id: "x", kind: "open", count: 1, totals: [{ currency: "USD", amount: max }], cards: [card("m", "x", max)] },
        { id: "y", kind: "open", count: 2, totals: [{ currency: "USD", amount: 2n * max }], cards: [card("n", "y", max), card("o", "y", max)] },
      ],
    };
    expect(col(applyMove(s, "m", "y"), "y").totals).toEqual([{ currency: "USD", amount: 3n * max }]);
  });

  it("same stage returns the same object", () => {
    const s = board();
    expect(applyMove(s, "a", "lead")).toBe(s);
  });

  it("unknown deal id returns the same object", () => {
    const s = board();
    expect(applyMove(s, "zzz", "won")).toBe(s);
    expect(applyMove(s, "a", "nope")).toBe(s);
    expect(findStage(s, "zzz")).toBeNull();
  });

  it("does not mutate the input", () => {
    const s = board();
    const snapshot = structuredClone(s);
    applyMove(s, "a", "won");
    applyMove(s, "b", "lost");
    expect(s).toEqual(snapshot);
  });

  it("revertMove restores the exact previous object when nothing else changed", () => {
    const prev = board();
    const next = applyMove(prev, "a", "won");
    expect(revertMove(next, next, prev, "a", "lead")).toBe(prev);
  });

  it("revertMove moves only the failed card back when another move landed meanwhile", () => {
    const prev = board();
    const next = applyMove(prev, "a", "won");
    const cur = applyMove(next, "b", "lost");
    const r = revertMove(cur, next, prev, "a", "lead");
    expect(findStage(r, "a")).toBe("lead");
    expect(findStage(r, "b")).toBe("lost");
    expect(col(r, "won").count).toBe(1);
  });
});
