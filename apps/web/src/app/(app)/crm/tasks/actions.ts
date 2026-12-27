"use server";
import { archiveNote, archiveTask, createNote, createTask, setTaskDone, updateNote, updateTask } from "@orbit/module-crm/service";
import { done, runAction, type ActionResult } from "@/lib/action-result";
import { inShownOrg } from "@/lib/shown-org";

// Note and task server actions for record sections, My tasks and the calendar. Input is untrusted: the service's zod schemas validate it.
// Callers refresh the page after a result (router.refresh()), as the deal actions do.

export async function createNoteAction(shownOrg: unknown, input: unknown): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runAction(() => createNote(ctx, input))));
}

export async function updateNoteAction(shownOrg: unknown, input: unknown): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runAction(() => updateNote(ctx, input))));
}

export async function archiveNoteAction(shownOrg: unknown, input: unknown): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runAction(() => archiveNote(ctx, input))));
}

export async function createTaskAction(shownOrg: unknown, input: unknown): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runAction(() => createTask(ctx, input))));
}

export async function updateTaskAction(shownOrg: unknown, input: unknown): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runAction(() => updateTask(ctx, input))));
}

export async function setTaskDoneAction(shownOrg: unknown, input: unknown): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runAction(() => setTaskDone(ctx, input))));
}

export async function archiveTaskAction(shownOrg: unknown, input: unknown): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runAction(() => archiveTask(ctx, input))));
}
