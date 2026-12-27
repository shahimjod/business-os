export * from "./pipelines-read";
export * from "./deals";
export * from "./pipelines";
export * from "./board";
export * from "./dashboard";
export * from "./activity-schemas";
export type { Activity, SubjectRef } from "./subjects";
// Only the checked entry points: the tx helpers in subjects.ts / notes.ts stay module-internal.
export { archiveNote, createNote, updateNote, type Note } from "./notes";
export * from "./tasks";
export * from "./merge";
