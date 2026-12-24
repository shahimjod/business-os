import { notFound } from "next/navigation";
import { ImportWizard } from "@/components/directory/import/import-wizard";
import { guardPage } from "@/lib/settings-guard";
import { importCompaniesChunkAction, importPeopleChunkAction } from "./actions";

const KINDS = {
  companies: { permission: "directory.company.create", importChunk: importCompaniesChunkAction },
  people: { permission: "directory.person.create", importChunk: importPeopleChunkAction },
} as const;

export default async function ImportPage({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  if (kind !== "companies" && kind !== "people") notFound();
  const { permission, importChunk } = KINDS[kind];
  await guardPage(permission);
  return <ImportWizard key={kind} kind={kind} importChunk={importChunk} backHref={`/directory/${kind}`} />;
}
