import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SearchHit } from "@orbit/module-crm/search";

const searchRecordsAction = vi.fn<(q: string) => Promise<SearchHit[]>>();
vi.mock("./record-search-action", () => ({ searchRecordsAction: (q: string) => searchRecordsAction(q) }));

import { createRecordSearch } from "./use-record-search";

const hit = (label: string): SearchHit => ({ kind: "company", id: label, label, detail: null, href: `/directory/companies/${label}` });

beforeEach(() => {
  vi.useFakeTimers();
  searchRecordsAction.mockReset();
});
afterEach(() => vi.useRealTimers());

describe("createRecordSearch (the logic behind useRecordSearch)", () => {
  it("does not search under 2 characters", async () => {
    const onState = vi.fn();
    createRecordSearch(onState).set("a");
    await vi.advanceTimersByTimeAsync(500);
    expect(searchRecordsAction).not.toHaveBeenCalled();
    expect(onState).toHaveBeenLastCalledWith({ hits: [], loading: false });
  });

  it("debounces 200 ms", async () => {
    searchRecordsAction.mockResolvedValue([hit("acme")]);
    const s = createRecordSearch(vi.fn());
    s.set("ac");
    await vi.advanceTimersByTimeAsync(100);
    s.set("acm");
    await vi.advanceTimersByTimeAsync(199);
    expect(searchRecordsAction).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(searchRecordsAction).toHaveBeenCalledTimes(1);
    expect(searchRecordsAction).toHaveBeenCalledWith("acm");
  });

  it("drops stale responses", async () => {
    const resolvers: Record<string, (h: SearchHit[]) => void> = {};
    searchRecordsAction.mockImplementation((q) => new Promise((res) => (resolvers[q] = res)));
    const onState = vi.fn();
    const s = createRecordSearch(onState);
    s.set("ac");
    await vi.advanceTimersByTimeAsync(200);
    s.set("acme");
    await vi.advanceTimersByTimeAsync(200);
    resolvers.acme!([hit("fresh")]);
    await vi.advanceTimersByTimeAsync(0);
    resolvers.ac!([hit("stale")]);
    await vi.advanceTimersByTimeAsync(0);
    expect(onState).toHaveBeenLastCalledWith({ hits: [hit("fresh")], loading: false });
  });
});
