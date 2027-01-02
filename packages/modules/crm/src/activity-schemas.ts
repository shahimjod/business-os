import { idInput, noNul } from "@orbit/core/contact";
import { z } from "zod";

export const SUBJECT_TYPES = ["company", "person", "deal"] as const;
export type SubjectType = (typeof SUBJECT_TYPES)[number];

export const subjectRef = z.object({ subjectType: z.enum(SUBJECT_TYPES), subjectId: z.uuid() });
// No C0 controls except \t \n \r: jsonb stores each as a 6-byte escape, so 10,000 of them break activities_body_chk (23514).
// eslint-disable-next-line no-control-regex
const NO_CONTROL = /^[^\x00-\x08\x0B\x0C\x0E-\x1F]*$/;
const NO_CONTROL_MSG = "must not contain control characters";
export const noteText = z.string().trim().min(1).max(10_000).regex(NO_CONTROL, NO_CONTROL_MSG).refine(noNul);
const taskText = z.string().trim().max(2000).regex(NO_CONTROL, NO_CONTROL_MSG).refine(noNul);
export const dueDate = z.iso.date().refine((d) => d >= "2000-01-01" && d <= "2100-12-31", "date must be between 2000-01-01 and 2100-12-31");

const title = z.string().trim().min(1).max(200).refine(noNul);
const ownerId = z.string().min(1).max(64).refine(noNul);
const owner = z.enum(["me", "team", "any"]).default("me");

export const createNoteInput = subjectRef.extend({ text: noteText });
export const updateNoteInput = z.object({ id: z.uuid(), text: noteText });
export const createTaskInput = subjectRef.extend({ title, dueDate, text: taskText.optional(), ownerId: ownerId.optional() });
export const updateTaskInput = z.object({
  id: z.uuid(),
  title: title.optional(),
  dueDate: dueDate.optional(),
  text: taskText.nullable().optional(),
  ownerId: ownerId.optional(),
});
export const setTaskDoneInput = z.object({ id: z.uuid(), done: z.boolean() });
export { idInput };
const search = z.string().trim().max(200).refine(noNul).optional();
export const listTasksInput = z.object({
  q: search,
  owner,
  status: z.enum(["open", "done", "any"]).default("open"),
  due: z.enum(["any", "overdue", "today", "next7"]).default("any"),
  cursor: z.string().max(256).optional(),
  limit: z.number().int().min(1).max(100).default(50),
});

const DAY_MS = 86_400_000;
/** At most 42 days inclusive: a six-week month grid. */
export const taskCalendarInput = z
  .object({ from: dueDate, to: dueDate, owner, q: search })
  .refine((v) => v.to >= v.from, { path: ["to"], message: "to must not be before from" })
  .refine((v) => (Date.parse(v.to) - Date.parse(v.from)) / DAY_MS < 42, { path: ["to"], message: "range must be at most 42 days" });
