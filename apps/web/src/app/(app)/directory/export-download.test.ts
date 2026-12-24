import { describe, expect, it } from "vitest";
import { fetchExport } from "./export-download";

const answer = (res: Response) => fetchExport("/x", async () => res);
const csv = (headers: Record<string, string> = {}) =>
  new Response("a,b", {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="companies-2026-12-24.csv"', ...headers },
  });

describe("fetchExport", () => {
  it("returns the file under the server's name", async () => {
    const out = await answer(csv());
    expect(out).toMatchObject({ kind: "file", filename: "companies-2026-12-24.csv", total: undefined });
  });

  it("reports the total of a cut export", async () => {
    expect(await answer(csv({ "x-orbit-export-truncated": "1", "x-orbit-export-total": "12345" }))).toMatchObject({ total: 12345 });
  });

  it("reports a lost session", async () => {
    expect(await answer(new Response(null, { status: 401 }))).toEqual({ kind: "signedOut" });
  });

  it("never hands over anything that is not a CSV answer", async () => {
    expect(await answer(new Response("<html>", { headers: { "content-type": "text/html" } }))).toEqual({ kind: "failed" });
    expect(await answer(new Response(null, { status: 500 }))).toEqual({ kind: "failed" });
    expect(await fetchExport("/x", async () => Promise.reject(new TypeError("offline")))).toEqual({ kind: "failed" });
  });
});
