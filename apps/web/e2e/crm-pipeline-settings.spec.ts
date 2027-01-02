import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./helpers/a11y";
import { fillSignup, signUpAndLogIn, uniqueStamp, verifyAndLogIn } from "./helpers/auth";
import { latestEmailTo } from "./helpers/mailpit";

const toast = (page: Page, text: string) => page.getByText(text).filter({ visible: true }).first(); // Radix duplicates toast text in an announcer

async function addStage(page: Page, pipeline: string, name: string, percent: string) {
  await page.getByRole("button", { name: `Add stage to ${pipeline}` }).click();
  const dialog = page.getByRole("dialog", { name: `Add stage to ${pipeline}` });
  await dialog.getByLabel("Stage name").fill(name);
  await dialog.getByLabel("Win probability (%)").fill(percent);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
}

test("owner manages pipelines and stages; a member without crm.pipeline.manage is forbidden", async ({ page, browser }) => {
  const owner = await signUpAndLogIn(page, "Pipes");

  // The seeded default pipeline is listed.
  await page.goto("/settings/pipelines");
  await expect(page.getByRole("heading", { name: "Pipelines", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Stages of Sales" })).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("button", { name: "Make default: Sales" })).toHaveCount(0);
  await expectNoSeriousA11yViolations(page);

  // New pipeline (starts with the standard stages).
  await page.getByRole("button", { name: "New pipeline" }).click();
  const create = page.getByRole("dialog", { name: "New pipeline" });
  await expect(create).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await create.getByLabel("Pipeline name").fill("Renewals");
  await create.getByRole("button", { name: "Save" }).click();
  await expect(create).toBeHidden();
  await expect(toast(page, "Pipeline created")).toBeVisible();

  // Duplicate name -> the service's conflict as a toast.
  await page.getByRole("button", { name: "New pipeline" }).click();
  const duplicate = page.getByRole("dialog", { name: "New pipeline" });
  await duplicate.getByLabel("Pipeline name").fill("renewals");
  await duplicate.getByRole("button", { name: "Save" }).click();
  await expect(toast(page, "A pipeline with that name already exists.")).toBeVisible();
  // Not Escape: the toast is the topmost dismissable layer and would swallow it.
  await duplicate.getByRole("button", { name: "Close", exact: true }).click();
  await expect(duplicate).toBeHidden();

  // Two stages, appended after the 6 standard ones.
  const toggle = page.getByRole("button", { name: "Stages of Renewals" });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const stages = page.getByRole("region", { name: "Stages of Renewals" }).getByRole("listitem");
  await addStage(page, "Renewals", "Discovery", "15");
  await expect(stages).toHaveCount(7);
  await addStage(page, "Renewals", "Contract", "60.5");
  await expect(stages).toHaveCount(8);
  await expect(stages.nth(6)).toContainText("Discovery");
  await expect(stages.nth(7)).toContainText("Contract");
  await expect(stages.nth(7)).toContainText("60.5%");

  // The type is shown on an existing stage but cannot be changed; Cancel saves nothing.
  await stages.nth(6).getByRole("button", { name: "Edit stage Discovery" }).click();
  const edit = page.getByRole("dialog", { name: "Edit stage" });
  await expect(edit.getByRole("combobox", { name: "Type" })).toBeDisabled();
  await expect(edit.getByRole("combobox", { name: "Type" })).toHaveText("Open");
  await edit.getByLabel("Stage name").fill("Never saved");
  await edit.getByRole("button", { name: "Cancel" }).click();
  await expect(edit).toBeHidden();
  await expect(stages.nth(6)).toContainText("Discovery");

  // Reorder with the keyboard: Contract moves above Discovery and keeps focus.
  const up = page.getByRole("button", { name: "Move Contract up" });
  await up.focus();
  await page.keyboard.press("Enter");
  await expect(toast(page, "Stage order saved")).toBeVisible();
  await expect(stages.nth(6)).toContainText("Contract");
  await expect(stages.nth(7)).toContainText("Discovery");
  await expect(up).toBeFocused();
  await expect(page.getByRole("button", { name: "Move Discovery down" })).toBeDisabled();
  await expectNoSeriousA11yViolations(page);

  // The service's rules surface as toasts: the only won stage cannot be archived.
  await page.getByRole("button", { name: "Archive stage Won" }).last().click();
  const archiveWon = page.getByRole("dialog", { name: "Archive stage Won?" });
  await archiveWon.getByRole("button", { name: "Archive" }).click();
  await expect(toast(page, "A pipeline needs at least one won stage.")).toBeVisible();
  await archiveWon.getByRole("button", { name: "Close", exact: true }).click();
  await expect(archiveWon).toBeHidden();

  // Make Renewals the default; Sales can then be archived.
  await page.getByRole("button", { name: "Make default: Renewals" }).click();
  await expect(toast(page, "Renewals is now the default pipeline")).toBeVisible();
  await expect(page.getByRole("button", { name: "Make default: Renewals" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Make default: Sales" })).toBeVisible();
  await page.getByRole("button", { name: "Archive pipeline Sales" }).click();
  await page.getByRole("dialog", { name: "Archive Sales?" }).getByRole("button", { name: "Archive" }).click();
  await expect(toast(page, "Pipeline archived")).toBeVisible();
  await expect(page.getByRole("button", { name: "Stages of Sales" })).toHaveCount(0);

  // Persisted: after a reload the default pipeline (Renewals) opens with the new order.
  await page.reload();
  await expect(page.getByRole("button", { name: "Stages of Renewals" })).toHaveAttribute("aria-expanded", "true");
  await expect(stages.nth(6)).toContainText("Contract");
  await expect(stages.nth(7)).toContainText("Discovery");

  // A member (no crm.pipeline.manage) gets the forbidden page.
  const email = `e2e-pipes-${uniqueStamp()}@example.com`;
  await page.goto("/settings/members?invite=1");
  const invite = page.getByRole("dialog", { name: "Invite member" });
  await invite.getByLabel("Email").fill(email);
  await invite.getByRole("button", { name: "Send invitation" }).click();
  await expect(invite).toBeHidden();
  const link = (await latestEmailTo(email)).links.find((l) => /\/invite\/[A-Za-z0-9_-]+$/.test(l));
  expect(link).toBeTruthy();
  const memberContext = await browser.newContext();
  const b = await memberContext.newPage();
  await b.goto(link!);
  await b.getByRole("link", { name: "Create an account" }).click();
  await fillSignup(b, { name: "Mo Member", email });
  await verifyAndLogIn(b, email);
  await expect(b).toHaveURL(/\/invite\//);
  await b.getByRole("button", { name: "Accept invitation" }).click();
  await expect(b).toHaveURL(/\/$/);
  await expect(b.getByRole("button", { name: `Organization: ${owner.orgName}` })).toBeVisible();
  await b.goto("/settings/pipelines");
  await expect(b.getByRole("heading", { name: "You do not have access to this page" })).toBeVisible();
  await expect(b.getByRole("button", { name: "New pipeline" })).toHaveCount(0);
  await expect(b.getByRole("link", { name: "Pipelines" })).toHaveCount(0);
  await expectNoSeriousA11yViolations(b);
  await memberContext.close();
});
