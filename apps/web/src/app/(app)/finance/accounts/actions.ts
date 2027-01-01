"use server";
import { archiveAccount, createAccount, setOpeningBalance, updateAccount } from "@orbit/module-finance/service";
import { runBooksAction } from "@/components/finance/service-errors";
import { done, runAction, type ActionResult } from "@/lib/action-result";
import { inShownOrg } from "@/lib/shown-org";

export async function createAccountAction(shownOrg: unknown, input: unknown): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runAction(() => createAccount(ctx, input))));
}

export async function updateAccountAction(shownOrg: unknown, input: unknown): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runAction(() => updateAccount(ctx, input))));
}

export async function setOpeningBalanceAction(shownOrg: unknown, input: unknown): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runBooksAction(() => setOpeningBalance(ctx, input))));
}

export async function archiveAccountAction(shownOrg: unknown, id: string): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runAction(() => archiveAccount(ctx, { id }))));
}
