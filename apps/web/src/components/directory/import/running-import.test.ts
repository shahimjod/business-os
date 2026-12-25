import { afterEach, describe, expect, it, vi } from "vitest";
import { isImportRunning, trackImport } from "./running-import";

afterEach(() => vi.unstubAllGlobals());

const leaving = (target: EventTarget) => {
  const event = new Event("beforeunload", { cancelable: true });
  target.dispatchEvent(event);
  return event.defaultPrevented;
};

describe("trackImport", () => {
  it("warns before the tab closes and reports a running import until each one has ended", () => {
    const target = new EventTarget();
    vi.stubGlobal("window", target);
    expect([isImportRunning(), leaving(target)]).toEqual([false, false]);

    const first = trackImport();
    const second = trackImport();
    expect([isImportRunning(), leaving(target)]).toEqual([true, true]);

    first();
    expect([isImportRunning(), leaving(target)]).toEqual([true, true]);
    second();
    expect([isImportRunning(), leaving(target)]).toEqual([false, false]);
  });
});
