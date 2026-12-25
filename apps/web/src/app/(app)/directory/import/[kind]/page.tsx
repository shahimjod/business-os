import { notFound } from "next/navigation";
import { can } from "@orbit/core";
import { listFieldDefinitions } from "@orbit/core/custom-fields";
import { ImportWizard } from "@/components/directory/import/import-wizard";
import { guardPage } from "@/lib/settings-guard";
import { importCompaniesChunkAction, importPeopleChunkAction, previewCompaniesChunkAction, previewPeopleChunkAction } from "./actions";

export const instant = false;

const KINDS = {
  companies: { object: "company", permission: "directory.company.create", importChunk: importCompaniesChunkAction, checkChunk: previewCompaniesChunkAction },
  people: { object: "person", permission: "directory.person.create", importChunk: importPeopleChunkAction, checkChunk: previewPeopleChunkAction },
} as const;

export default async function ImportPage({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  if (kind !== "companies" && kind !== "people") notFound();
  const { object, permission, importChunk, checkChunk } = KINDS[kind];
  const { ctx } = await guardPage(permission);
  const fields = can(ctx.grants, `directory.${object}.read`) ? await listFieldDefinitions(ctx, { objectType: object }) : [];
  return (
    <ImportWizard
      // A new organization gets a new wizard; the bound id lets the action refuse a stale one.
      key={`${ctx.tenantId}:${kind}`}
      kind={kind}
      importChunk={importChunk.bind(null, ctx.tenantId)}
      checkChunk={checkChunk.bind(null, ctx.tenantId)}
      requiredFields={fields.filter((f) => f.required).map((f) => f.label)}
      backHref={`/directory/${kind}`}
    />
  );
}
