export type Scope = "own" | "team" | "all";
export type Grant = { permission: string; scope: Scope };

const SHAPE = /^[a-z][a-z0-9_-]*\.[a-z][a-z0-9_-]*\.[a-z][a-z0-9_-]*$/;
const registry = new Set<string>();
const memberWritableSet = new Set<string>();

/** Idempotent: re-registering the same permissions is a no-op; different ones accumulate. */
export function registerPermissions(
  module: string,
  perms: readonly string[],
  memberWritable: readonly string[] = [],
): void {
  for (const p of [...perms, ...memberWritable]) {
    if (!SHAPE.test(p)) throw new Error(`Malformed permission "${p}" (expected module.resource.action)`);
    if (!p.startsWith(`${module}.`)) throw new Error(`Permission "${p}" must start with "${module}."`);
  }
  for (const p of perms) registry.add(p);
  for (const p of memberWritable) {
    registry.add(p);
    memberWritableSet.add(p);
  }
}

export const allPermissions = (): string[] => [...registry];
export const memberWritablePermissions = (): string[] => [...memberWritableSet];

registerPermissions("org", [
  "org.settings.read",
  "org.settings.update",
  "org.member.read",
  "org.member.invite",
  "org.member.update",
  "org.member.remove",
  "org.team.manage",
  "org.tax.manage",
  "org.currency.manage",
  "org.field.manage",
  "org.audit.read",
  "org.audit.values", // audit before/after payloads; not .read and not member-writable, so only Owner/Admin (`*`) hold it by default
]);

// Saved views: sharing a view with the tenant is not member-writable, so only Owner/Admin (`*`) hold it.
registerPermissions("views", ["views.view.share"]);

// Directory (companies, people) is core: shared by CRM, Finance, Support, Marketing, Projects.
// Existing tenants got these grants via migration 0014_directory_grants.
registerPermissions(
  "directory",
  ["directory.company.read", "directory.person.read"],
  ["company", "person"].flatMap((r) => ["create", "update", "archive"].map((a) => `directory.${r}.${a}`)),
);

// CRM deals and pipelines. Registered here (not in the CRM package) so defaultRoleGrants() at signup sees them.
// Pipelines are read with crm.deal.read; crm.pipeline.manage is not member-writable, so only Owner/Admin (`*`) hold it.
// Existing tenants got member/viewer grants via migration 0019_crm_deals.
registerPermissions("crm", ["crm.deal.read", "crm.pipeline.manage"], ["crm.deal.create", "crm.deal.update", "crm.deal.archive"]);

// CRM notes and tasks (rows of the kernel `activities` table). Members read all and write their own; Owner/Admin hold `*`.
// Existing tenants got member/viewer grants via migration 0020_activities_tasks_notes.
registerPermissions(
  "crm",
  ["crm.note.read", "crm.task.read"],
  ["note", "task"].flatMap((r) => ["create", "update", "archive"].map((a) => `crm.${r}.${a}`)),
);

// Finance. Registered here (not in the Finance package) so that every process knows them. They end in .view, not .read, and none is
// member-writable: only Owner/Admin (`*`) and Accountant (`finance.*`) hold them. Existing tenants got the Accountant role via 0024_finance_books.
registerPermissions("finance", [
  "finance.document.view",
  "finance.document.write",
  "finance.document.issue",
  "finance.payment.record",
  "finance.books.view",
  "finance.books.manage",
]);
