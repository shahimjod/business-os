import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listedOptions, pickResult, searchLater, type ComboboxOption } from "./combobox";

const opt = (value: string): ComboboxOption => ({ value, label: `Company ${value}` });

describe("searchLater", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("waits before asking the server, and a cancelled wait never asks", async () => {
    const run = vi.fn(async () => [opt("1")]);
    const publish = vi.fn();
    const cancel = searchLater(run, publish);
    await vi.advanceTimersByTimeAsync(199);
    expect(run).not.toHaveBeenCalled();
    cancel();
    await vi.advanceTimersByTimeAsync(500);
    expect(run).not.toHaveBeenCalled();
    searchLater(run, publish);
    await vi.advanceTimersByTimeAsync(200);
    expect(publish).toHaveBeenCalledWith([opt("1")]);
  });

  it("drops an answer that arrives after a newer search replaced it", async () => {
    const publish = vi.fn();
    let answerOld!: (o: ComboboxOption[]) => void;
    const cancelOld = searchLater(() => new Promise((res) => (answerOld = res)), publish);
    await vi.advanceTimersByTimeAsync(200);
    cancelOld();
    searchLater(async () => [opt("new")], publish);
    await vi.advanceTimersByTimeAsync(200);
    answerOld([opt("old")]);
    await vi.advanceTimersByTimeAsync(0);
    expect(publish.mock.calls).toEqual([[[opt("new")]]]);
  });

  it("reports a failed search as an error, not as an empty answer", async () => {
    const publish = vi.fn();
    searchLater(() => Promise.reject(new Error("offline")), publish);
    await vi.advanceTimersByTimeAsync(200);
    expect(publish.mock.calls).toEqual([["error"]]);
  });
});

describe("listedOptions", () => {
  const chosen = opt("25");

  it("keeps the chosen option listed when the unfiltered results do not hold it", () => {
    expect(listedOptions([opt("1")], chosen, "")).toEqual([chosen, opt("1")]);
    expect(listedOptions([opt("1"), chosen], chosen, "")).toEqual([opt("1"), chosen]);
  });

  it("shows only the server's answer while a query is typed, and nothing before it arrives", () => {
    expect(listedOptions([opt("1")], chosen, "Company 1")).toEqual([opt("1")]);
    expect(listedOptions(null, chosen, "Company 1")).toEqual([]);
  });
});

describe("pickResult", () => {
  const chosen = opt("25");

  it("picks another option, and picking the chosen one again clears it", () => {
    expect(pickResult(opt("1"), "25", { open: true, loading: false })).toEqual(opt("1"));
    expect(pickResult(chosen, "25", { open: true, loading: false })).toBeNull();
  });

  it("ignores a second Enter while the popover is closing", () => {
    expect(pickResult(chosen, "25", { open: false, loading: false })).toBeUndefined();
  });

  it("keeps the choice when its row is pressed before the results arrive", () => {
    expect(pickResult(chosen, "25", { open: true, loading: true })).toBeUndefined();
    expect(pickResult(opt("1"), "25", { open: true, loading: true })).toEqual(opt("1"));
  });
});
