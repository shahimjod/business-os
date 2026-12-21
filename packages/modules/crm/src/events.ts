export const CRM_DEAL_CREATED = "crm.deal.created";
export const CRM_DEAL_UPDATED = "crm.deal.updated";
export const CRM_DEAL_STAGE_CHANGED = "crm.deal.stage_changed";
export const CRM_DEAL_WON = "crm.deal.won";
export const CRM_DEAL_LOST = "crm.deal.lost";
export const CRM_DEAL_ARCHIVED = "crm.deal.archived";
export const CRM_DEAL_RESTORED = "crm.deal.restored";
export const CRM_PIPELINE_CHANGED = "crm.pipeline.changed";

/** Payloads carry ids only. `changed` (field names) is set on crm.deal.updated only. */
export type CrmDealEvent = { tenantId: string; dealId: string; changed?: string[] };
export type CrmDealStageChanged = { tenantId: string; dealId: string; pipelineId: string; fromStageId: string; toStageId: string };
/** crm.deal.won / crm.deal.lost: amount is bigint minor units as a decimal string. */
export type CrmDealClosed = { tenantId: string; dealId: string; amount: string; currency: string };
export type CrmPipelineChanged = { tenantId: string; pipelineId: string; action: string };
