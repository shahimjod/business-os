import { forbidden } from "next/navigation";
import { listPipelines } from "@orbit/module-crm/service";
import { PipelinesView } from "@/components/settings/pipelines-view";
import { guardPage } from "@/lib/settings-guard";

// Reads the session; instant-navigation validation renders without one and hits the login redirect.
export const instant = false;

export default async function PipelinesPage() {
  const { ctx, can } = await guardPage("crm.pipeline.manage");
  if (!can("crm.deal.read")) forbidden(); // listPipelines reads with crm.deal.read
  return <PipelinesView pipelines={await listPipelines(ctx, {})} />;
}
