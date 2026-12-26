import { expect, test } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./helpers/a11y";
import { fillSignup, signUpAndLogIn, uniqueStamp, verifyAndLogIn } from "./helpers/auth";
import { latestEmailTo } from "./helpers/mailpit";
import { openPalette } from "./helpers/palette";

test("owner invites a member; the member joins via the emailed link; last owner cannot demote self", async ({ page, browser }) => {
  const owner = await signUpAndLogIn(page, "Owner");
  const bEmail = `e2e-b-${uniqueStamp()}@example.com`;

  // Palette command opens the invite dialog through ?invite=1.
  await openPalette(page, "Invite member");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/settings\/members\?invite=1$/);
  const dialog = page.getByRole("dialog", { name: "Invite member" });
  await expect(dialog).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await dialog.getByLabel("Email").fill(bEmail);
  await dialog.getByRole("button", { name: "Send invitation" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Invitation sent").first()).toBeVisible();
  await expect(page.getByRole("region", { name: "Pending invitations" })).toContainText(bEmail);

  // Keyboard: the dialog closes on Escape and focus returns to its trigger.
  const inviteButton = page.getByRole("button", { name: "Invite member" });
  await inviteButton.click();
  await expect(page.getByRole("dialog", { name: "Invite member" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Invite member" })).toBeHidden();
  await expect(inviteButton).toBeFocused();
  await expectNoSeriousA11yViolations(page);

  // B: signs up from the invite link, verifies, logs in, lands back on the invite, accepts.
  const mail = await latestEmailTo(bEmail);
  const link = mail.links.find((l) => /\/invite\/[A-Za-z0-9_-]+$/.test(l));
  expect(link).toBeTruthy();
  expect(link!.startsWith("http://localhost:3000/invite/")).toBe(true);

  const bContext = await browser.newContext();
  const b = await bContext.newPage();
  await b.goto(link!);
  await expect(b.getByText("You have been invited")).toBeVisible();
  await b.getByRole("link", { name: "Create an account" }).click();
  await expect(b).toHaveURL(/\/signup\?next=/);
  await fillSignup(b, { name: "Bea Member", email: bEmail, orgName: `B Own Org ${uniqueStamp()}` });
  await verifyAndLogIn(b, bEmail);
  await expect(b).toHaveURL(/\/invite\//);
  await b.getByRole("button", { name: "Accept invitation" }).click();
  await expect(b).toHaveURL(/\/$/);
  await expect(b.getByRole("button", { name: `Organization: ${owner.orgName}` })).toBeVisible();

  // B is a Member: no invite button, no invite palette command.
  await b.goto("/settings/members");
  await expect(b.getByRole("table")).toContainText(owner.email);
  await expect(b.getByRole("table")).toContainText(bEmail);
  await expect(b.getByRole("button", { name: "Invite member" })).toHaveCount(0);
  await expectNoSeriousA11yViolations(b);
  await openPalette(b, "Invite");
  await expect(b.getByRole("option", { name: "Invite member" })).toHaveCount(0);
  await bContext.close();

  // The sole owner cannot demote themselves.
  await page.goto("/settings/members");
  await expect(page.getByRole("table")).toContainText(bEmail);
  const myRole = page.getByRole("combobox", { name: `Role for ${owner.name}` });
  await myRole.click();
  await page.getByRole("option", { name: "Member" }).click();
  await expect(page.getByText(/at least one owner/).first()).toBeVisible();
  await expect(myRole).toContainText("Owner");

  // Removing a member: cancelling returns focus to the row's button; once the row is gone focus stays in the table.
  await page.keyboard.press("Escape");
  const remove = page.getByRole("button", { name: "Remove Bea Member" });
  const confirm = page.getByRole("dialog");
  await remove.click();
  await page.keyboard.press("Escape");
  await expect(remove).toBeFocused();
  await remove.click();
  await confirm.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page.getByRole("table")).not.toContainText(bEmail);
  await expect(page.getByRole("table")).toBeFocused();
});
