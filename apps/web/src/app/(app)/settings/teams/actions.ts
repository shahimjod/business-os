"use server";
import { createTeam, deleteTeam, renameTeam, setTeamMembers } from "@orbit/module-org/service";
import { done, runAction, type ActionResult } from "@/lib/action-result";
import { getRequestContext } from "@/lib/request-context";
import { inShownOrg } from "@/lib/shown-org";

export async function createTeamAction(shownOrg: unknown, name: string): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runAction(() => createTeam(ctx, { name }))));
}

export async function renameTeamAction(teamId: string, name: string): Promise<ActionResult> {
  const ctx = await getRequestContext();
  return done(await runAction(() => renameTeam(ctx, { teamId, name })));
}

export async function deleteTeamAction(teamId: string): Promise<ActionResult> {
  const ctx = await getRequestContext();
  return done(await runAction(() => deleteTeam(ctx, { teamId })));
}

export async function setTeamMembersAction(teamId: string, userIds: string[]): Promise<ActionResult> {
  const ctx = await getRequestContext();
  return done(await runAction(() => setTeamMembers(ctx, { teamId, userIds })));
}
