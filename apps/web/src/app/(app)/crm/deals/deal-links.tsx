"use client";
import { useRef } from "react";
import { t } from "@orbit/core/i18n";
import { Combobox, type ComboboxOption, FormField } from "@orbit/ui";
import { companyToFill, createName, nameParts, withCreate, type CreateLinks, type PersonOption } from "@/components/crm/link-options";
import { useOrgAction } from "@/components/shell/shown-org";
import { useToast } from "@/components/toaster";
import { createCompanyAction } from "../../directory/companies/actions";
import { createPersonAction, searchCompaniesAction } from "../../directory/people/actions";
import { searchPeopleAction } from "./actions";

/** Company and Person of a deal: search, create the typed name, and the person's company into an empty Company. */
export function DealLinks(props: {
  company: ComboboxOption | null;
  person: ComboboxOption | null;
  onCompany(o: ComboboxOption | null): void;
  onPerson(o: ComboboxOption | null): void;
  companyHidden?: boolean;
  canCreate: CreateLinks;
  errors: Record<string, string>;
  /** True while a record is being created: saving now would lose the link. */
  onBusy(busy: boolean): void;
}) {
  const toast = useToast();
  const createCompany = useOrgAction(createCompanyAction);
  const createPerson = useOrgAction(createPersonAction);
  // A ref, not a disabled field: the field that opened the list keeps the focus.
  const creating = useRef(false);

  async function create(kind: "company" | "person", name: string) {
    if (creating.current) return;
    creating.current = true;
    props.onBusy(true);
    try {
      const r =
        kind === "company"
          ? await createCompany({ name, domain: "", website: "", phone: "", industry: "", customFields: {}, ownerId: null })
          : await createPerson({ ...nameParts(name), email: "", phone: "", jobTitle: "", companyId: null, customFields: {} });
      if (r.ok) {
        (kind === "company" ? props.onCompany : props.onPerson)({ value: r.data.id, label: name });
        toast({ title: t(kind === "company" ? "crm.deal.companyCreated" : "crm.deal.personCreated", { name }) });
      } else {
        // Field errors (a required custom field, a name that is too long) have no field here.
        toast({ title: r.toast ?? t("crm.deal.linkNotCreated", { name, page: t(kind === "company" ? "directory.companies" : "directory.people") }), tone: "danger" });
      }
    } catch {
      toast({ title: t("auth.genericError"), tone: "danger" });
    } finally {
      creating.current = false;
      props.onBusy(false);
    }
  }

  function pick(kind: "company" | "person", o: ComboboxOption | null) {
    const name = o && createName(o);
    if (name) return void create(kind, name);
    if (kind === "company") return props.onCompany(o);
    props.onPerson(o);
    const company = companyToFill(o as PersonOption | null, props.company, !!props.companyHidden);
    if (company) props.onCompany(company);
  }

  const status = { loadingText: t("common.loading"), errorText: t("auth.genericError") };
  return (
    <>
      <FormField label={t("crm.deal.field.company")} error={props.errors.companyId}>
        {(p) => (
          <Combobox
            {...p}
            {...status}
            aria-label={t("crm.deal.field.company")}
            options={props.company ? [props.company] : []}
            value={props.company?.value ?? null}
            onValueChange={(_, o) => pick("company", o)}
            onSearch={async (q) => withCreate(await searchCompaniesAction(q), q, props.canCreate.company ? (name) => t("crm.deal.createCompany", { name }) : null)}
          />
        )}
      </FormField>
      <FormField label={t("crm.deal.field.person")} error={props.errors.personId}>
        {(p) => (
          <Combobox
            {...p}
            {...status}
            aria-label={t("crm.deal.field.person")}
            options={props.person ? [props.person] : []}
            value={props.person?.value ?? null}
            onValueChange={(_, o) => pick("person", o)}
            onSearch={async (q) => withCreate(await searchPeopleAction(q), q, props.canCreate.person ? (name) => t("crm.deal.createPerson", { name }) : null)}
          />
        )}
      </FormField>
    </>
  );
}
