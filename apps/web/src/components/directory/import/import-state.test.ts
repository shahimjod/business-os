import { parseCsvText } from "@orbit/module-directory/csv";
import { describe, expect, it, vi } from "vitest";
import type { ParsedCsv } from "@orbit/module-directory/csv";
import { checkChunks, importReducer, initialImportState, runChunks, type ImportAction, type ImportState } from "./import-state";

const csv: ParsedCsv = {
  headers: ["First name", "Email"],
  rows: [
    ["Ann", "ann@example.com"],
    ["Bob", "not-an-email"],
    ["Cid", "ann@example.com"],
    ["Dee", "dee@example.com"],
  ],
};

const run = (...actions: ImportAction[]): ImportState => actions.reduce(importReducer, initialImportState("people"));
const parsed: ImportAction = { type: "parsed", outcome: { ok: true, csv } };

const many = (n: number): ImportAction => ({
  type: "parsed",
  outcome: { ok: true, csv: { headers: ["First name"], rows: Array.from({ length: n }, (_, i) => [`P${i}`]) } },
});
const chunk = (created: number, duplicateRows: number[] = [], unlinkedRows: number[] = []): ImportAction => ({
  type: "chunkDone",
  result: { created, duplicateRows, unlinkedRows },
});

describe("importReducer", () => {
  it("parsed ok -> map with suggested mapping", () => {
    expect(run(parsed)).toMatchObject({ step: "map", mapping: ["firstName", "email"] });
  });

  it("parsed !ok -> upload with error code", () => {
    expect(run({ type: "parsed", outcome: { ok: false, code: "malformed", row: 3 } })).toMatchObject({
      step: "upload",
      error: { code: "malformed", row: 3 },
    });
  });

  it("setColumn changes one index", () => {
    expect(run(parsed, { type: "setColumn", index: 1, field: null })).toMatchObject({ mapping: ["firstName", null] });
  });

  it("toPreview is ignored while name is unmapped", () => {
    expect(run(parsed, { type: "setColumn", index: 0, field: null }, { type: "toPreview" }).step).toBe("map");
  });

  it("toPreview splits valid / issues / in-file duplicates", () => {
    const state = run(parsed, { type: "toPreview" });
    if (state.step !== "preview") throw new Error(state.step);
    expect(state.valid.map((r) => r.row)).toEqual([2, 3, 5]);
    expect(state.issues).toEqual([]);
    expect(state.warnings).toEqual([{ row: 3, field: "email", code: "invalid", value: "not-an-email" }]);
    expect(state.inFileDuplicateRows).toEqual([4]);
  });

  it("reports a value with a NUL character (a UTF-16 file) as not valid", () => {
    const state = run(
      { type: "parsed", outcome: { ok: true, csv: { headers: ["First name"], rows: [["A\u0000nn"]] } } },
      { type: "toPreview" },
    );
    expect(state).toMatchObject({ step: "preview", valid: [], issues: [{ row: 2, field: "firstName", code: "invalid" }] });
  });

  it("start chunks 2500 valid rows into 3 chunks", () => {
    const state = run(many(2500), { type: "toPreview" }, { type: "start" });
    if (state.step !== "importing") throw new Error(state.step);
    expect(state.chunks.map((c) => c.length)).toEqual([1000, 1000, 500]);
  });

  it("start is ignored with no valid rows", () => {
    expect(run(many(0), { type: "toPreview" }, { type: "start" }).step).toBe("preview");
  });

  it("chunkDone x3 -> done with summed totals", () => {
    const state = run(many(2500), { type: "toPreview" }, { type: "start" }, chunk(999, [2]), chunk(998, [3, 4], [5]), chunk(500));
    expect(state).toEqual({
      step: "done",
      kind: "people",
      totals: { created: 2497, duplicates: 3, inFileDuplicates: 0, errorRows: [], unlinked: 1 },
    });
  });

  it("carries invalid and in-file duplicates from the preview", () => {
    const noName: ImportAction = { type: "parsed", outcome: { ok: true, csv: { ...csv, rows: csv.rows.map((r, i) => (i === 1 ? ["", "bob@example.com"] : r)) } } };
    expect(run(noName, { type: "toPreview" }, { type: "start" }, chunk(2))).toMatchObject({
      step: "done",
      totals: { created: 2, errorRows: [3], inFileDuplicates: 1 },
    });
  });

  it("chunkFailed after 1 chunk -> done with failure and created from chunk 1 only", () => {
    const state = run(many(2500), { type: "toPreview" }, { type: "start" }, chunk(1000), { type: "chunkFailed", message: "boom" });
    expect(state).toMatchObject({ step: "done", failure: "boom", totals: { created: 1000 } });
  });

  it("back from preview keeps the mapping", () => {
    const state = run(parsed, { type: "setColumn", index: 1, field: null }, { type: "toPreview" }, { type: "back" });
    expect(state).toMatchObject({ step: "map", mapping: ["firstName", null] });
    expect(importReducer(state, { type: "back" }).step).toBe("upload");
  });

  it("reset -> upload", () => {
    expect(run(parsed, { type: "reset" })).toEqual({ step: "upload", kind: "people" });
  });
});

describe("runChunks", () => {
  const chunks = [[{ row: 2, firstName: "a" }], [{ row: 3, firstName: "b" }], [{ row: 4, firstName: "c" }]];
  const ok = { ok: true as const, data: { created: 1, duplicateRows: [], unlinkedRows: [] } };

  const collect = async (importChunk: Parameters<typeof runChunks>[1]) => {
    const actions: ImportAction[] = [];
    await runChunks(chunks, importChunk, (a) => actions.push(a));
    return actions;
  };

  it("sends one chunk at a time", async () => {
    let inFlight = 0;
    let max = 0;
    const actions = await collect(async () => {
      max = Math.max(max, ++inFlight);
      await Promise.resolve();
      inFlight--;
      return ok;
    });
    expect(max).toBe(1);
    expect(actions.map((a) => a.type)).toEqual(["chunkDone", "chunkDone", "chunkDone"]);
  });

  it("stops at a failed ActionResult and passes its toast", async () => {
    const importChunk = vi.fn().mockResolvedValueOnce(ok).mockResolvedValueOnce({ ok: false, toast: "No permission" });
    const actions = await collect(importChunk);
    expect(importChunk).toHaveBeenCalledTimes(2);
    expect(actions[1]).toEqual({ type: "chunkFailed", message: "No permission" });
  });

  it("turns a rejected call into chunkFailed", async () => {
    const actions = await collect(vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    expect(actions).toEqual([{ type: "chunkFailed", message: "Something went wrong", lost: true }]);
  });
});

describe("check step", () => {
  const preview = () => run(parsed, { type: "toPreview" });

  it("keeps a check result only for the rows it was made for", () => {
    const state = preview();
    if (state.step !== "preview") throw new Error(state.step);
    const check = { existing: 1, nameExists: 0, linked: 0, unlinked: 0, repeatedNames: [] };
    expect(importReducer(state, { type: "checked", valid: state.valid, check })).toMatchObject({ check });
    expect(importReducer(state, { type: "checked", valid: [...state.valid], check })).toBe(state);
  });

  it("adds up the chunks; a skipped row is neither linked nor unlinked", async () => {
    const chunks = [
      [{ row: 2, firstName: "A", companyName: "X" }, { row: 3, firstName: "B", companyDomain: "x.example" }],
      [{ row: 4, firstName: "C", companyName: "Y" }, { row: 5, firstName: "D" }],
    ];
    const check = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, data: { existingRows: [2], nameExistsRows: [], unlinkedRows: [], nameKeys: [] } })
      .mockResolvedValueOnce({ ok: true, data: { existingRows: [], nameExistsRows: [], unlinkedRows: [4], nameKeys: [] } });
    expect(await checkChunks(chunks, check)).toEqual({ existing: 1, nameExists: 0, linked: 1, unlinked: 1, repeatedNames: [] });
  });

  it("reports a refused or lost call as a failed check", async () => {
    const chunks = [[{ row: 2, firstName: "A" }]];
    expect(await checkChunks(chunks, vi.fn().mockResolvedValue({ ok: false, toast: "No" }))).toEqual({ failure: "No" });
    expect(await checkChunks(chunks, vi.fn().mockRejectedValue(new TypeError("x")))).toEqual({ failure: "Something went wrong" });
  });
});

describe("a check the server says the import will fail", () => {
  it("is marked as blocking", async () => {
    const refused = { ok: false, toast: "Fields", fieldErrors: { customFields: ["required"] } };
    expect(await checkChunks([[{ row: 2, firstName: "A" }]], vi.fn().mockResolvedValue(refused))).toEqual({ failure: "Fields", blocked: true });
  });
});

describe("an abandoned check", () => {
  it("sends no further chunk", async () => {
    let stale = false;
    const check = vi.fn().mockImplementation(async () => {
      stale = true;
      return { ok: true, data: { existingRows: [], nameExistsRows: [], unlinkedRows: [], nameKeys: [] } };
    });
    await checkChunks([[{ row: 2, firstName: "A" }], [{ row: 3, firstName: "B" }]], check, () => stale);
    expect(check).toHaveBeenCalledTimes(1);
  });
});

describe("a chunk the server is too busy for", () => {
  const chunks = [[{ row: 2, firstName: "a" }], [{ row: 3, firstName: "b" }]];
  const ok = { ok: true as const, data: { created: 1, duplicateRows: [], unlinkedRows: [] } };
  const busy = { ok: false as const, busy: true as const, toast: "Busy" };
  const collect = async (importChunk: Parameters<typeof runChunks>[1]) => {
    const actions: ImportAction[] = [];
    const waits: number[] = [];
    await runChunks(chunks, importChunk, (a) => actions.push(a), async (ms) => void waits.push(ms));
    return { actions, waits };
  };

  it("is sent again after a growing wait", async () => {
    const importChunk = vi.fn().mockResolvedValueOnce(busy).mockResolvedValueOnce(busy).mockResolvedValue(ok);
    const { actions, waits } = await collect(importChunk);
    expect(actions.map((a) => a.type)).toEqual(["chunkDone", "chunkDone"]);
    expect(importChunk.mock.calls.map(([rows]) => rows)).toEqual([chunks[0], chunks[0], chunks[0], chunks[1]]);
    expect(waits).toEqual([1000, 2000]);
  });

  it("stops the import with the message after a few tries", async () => {
    const importChunk = vi.fn().mockResolvedValue(busy);
    const { actions, waits } = await collect(importChunk);
    expect(importChunk).toHaveBeenCalledTimes(5);
    expect(waits).toEqual([1000, 2000, 4000, 8000]);
    expect(actions).toEqual([{ type: "chunkFailed", message: "Busy", lost: true }]);
  });
});

describe("where a stopped import got to", () => {
  const many = (n: number) => `Name\r\n${Array.from({ length: n }, (_, i) => `p${i}`).join("\r\n")}`;
  const chunk = { type: "chunkDone" as const, result: { created: 1000, duplicateRows: [], unlinkedRows: [] } };
  const start = () => {
    const state = [{ type: "parsed" as const, outcome: parseCsvText(many(2500)) }, { type: "toPreview" as const }, { type: "start" as const }];
    return state.reduce(importReducer, initialImportState("companies"));
  };
  const stopped = (...actions: ImportAction[]) => actions.reduce(importReducer, start());

  it("is the last row of the last saved chunk", () => {
    expect(stopped(chunk, { type: "chunkFailed", message: "Limit" })).toMatchObject({ step: "done", lastRow: 1001 });
    expect(stopped({ type: "chunkFailed", message: "Limit" })).toMatchObject({ step: "done", lastRow: null });
  });

  it("is marked unsure when the answer was lost", async () => {
    expect(stopped(chunk, { type: "chunkFailed", message: "x", lost: true })).toMatchObject({ lastRow: 1001, lost: true });
    const actions: ImportAction[] = [];
    await runChunks([[{ row: 2, firstName: "a" }]], () => Promise.reject(new TypeError("offline")), (a) => actions.push(a));
    expect(actions).toEqual([{ type: "chunkFailed", message: "Something went wrong", lost: true }]);
  });
});

describe("a company name used twice in one file", () => {
  it("is found across chunks, with every row that has it", async () => {
    const answer = (nameKeys: { row: number; key: string }[]) => ({ ok: true as const, data: { existingRows: [], nameExistsRows: [], unlinkedRows: [], nameKeys } });
    const check = vi
      .fn()
      .mockResolvedValueOnce(answer([{ row: 2, key: "acme" }, { row: 3, key: "other" }]))
      .mockResolvedValueOnce(answer([{ row: 4, key: "acme" }]));
    const result = await checkChunks([[{ row: 2, name: "Acme" }, { row: 3, name: "Other" }], [{ row: 4, name: "ACME" }]], check);
    expect(result).toMatchObject({ repeatedNames: [2, 4] });
  });
});
