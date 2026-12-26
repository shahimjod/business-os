export const DIRECTORY_COMPANY_CREATED = "directory.company.created";
export const DIRECTORY_COMPANY_UPDATED = "directory.company.updated";
export const DIRECTORY_COMPANY_ARCHIVED = "directory.company.archived";
export const DIRECTORY_COMPANY_RESTORED = "directory.company.restored";
export const DIRECTORY_PERSON_CREATED = "directory.person.created";
export const DIRECTORY_PERSON_UPDATED = "directory.person.updated";
export const DIRECTORY_PERSON_ARCHIVED = "directory.person.archived";
export const DIRECTORY_PERSON_RESTORED = "directory.person.restored";

/** `changed` (field names) is set on *.updated only; an owner change is an update with changed = ["ownerId"]. */
export type DirectoryCompanyEvent = { tenantId: string; companyId: string; changed?: string[] };
export type DirectoryPersonEvent = { tenantId: string; personId: string; changed?: string[] };

export const DIRECTORY_COMPANY_MERGED = "directory.company.merged";
export const DIRECTORY_PERSON_MERGED = "directory.person.merged";
export const DIRECTORY_COMPANY_MERGE_UNDONE = "directory.company.merge_undone";
export const DIRECTORY_PERSON_MERGE_UNDONE = "directory.person.merge_undone";

/** One event per merge or undo, also for the archived (restored) record and all moved links. Both ids name companies, or both people. */
export type DirectoryMergeEvent = { tenantId: string; keptId: string; mergedId: string };
