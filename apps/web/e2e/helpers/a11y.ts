import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

/** Fails on any serious or critical axe violation on the current page. */
export async function expectNoSeriousA11yViolations(page: Page) {
  // Half-faded text has too little contrast: let running entrance animations end first (not the endless ones, such as skeletons).
  await page.evaluate(() =>
    Promise.all(document.getAnimations().filter((x) => x.playState === "running" && Number.isFinite(x.effect?.getComputedTiming().endTime)).map((x) => x.finished.catch(() => {}))),
  );
  const { violations } = await new AxeBuilder({ page }).analyze();
  const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}
