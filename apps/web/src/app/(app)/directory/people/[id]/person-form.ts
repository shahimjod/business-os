export type PersonFields = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  jobTitle: string;
  companyId: string | null;
};

/** Only the fields the user changed (trimmed). Empty object = nothing to save. */
export function diffPerson(initial: PersonFields, next: PersonFields): Partial<PersonFields> {
  const out: Partial<PersonFields> = {};
  for (const k of ["firstName", "lastName", "email", "phone", "jobTitle"] as const) {
    if (next[k].trim() !== initial[k].trim()) out[k] = next[k].trim();
  }
  if (next.companyId !== initial.companyId) out.companyId = next.companyId;
  return out;
}
