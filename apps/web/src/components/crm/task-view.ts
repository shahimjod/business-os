type Params = Record<string, string | string[] | undefined>;
export type TaskView = { owner: "me" | "team" | "any"; status: "open" | "done" | "any"; due: "any" | "overdue" | "today" | "next7" };

const DEFAULTS: TaskView = { owner: "me", status: "open", due: "any" };
const CHOICES: { [K in keyof TaskView]: readonly TaskView[K][] } = {
  owner: ["me", "team", "any"],
  status: ["open", "done", "any"],
  due: ["any", "overdue", "today", "next7"],
};

/** URL params to a view: first value of arrays; unknown values fall back to the default. */
export function parseTaskView(sp: Params): TaskView {
  const pick = <K extends keyof TaskView>(k: K): TaskView[K] => {
    const v = Array.isArray(sp[k]) ? sp[k][0] : sp[k];
    return CHOICES[k].find((c) => c === v) ?? DEFAULTS[k];
  };
  return { owner: pick("owner"), status: pick("status"), due: pick("due") };
}

/** Query string (no "?") with only the keys that differ from the defaults. */
export function toTaskSearchParams(v: TaskView): string {
  const p = new URLSearchParams();
  for (const k of ["owner", "status", "due"] as const) if (v[k] !== DEFAULTS[k]) p.set(k, v[k]);
  return p.toString();
}
