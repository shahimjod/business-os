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

export const CRM_NOTE_CREATED = "crm.note.created";
export const CRM_NOTE_UPDATED = "crm.note.updated";
export const CRM_NOTE_ARCHIVED = "crm.note.archived";
export const CRM_TASK_CREATED = "crm.task.created";
export const CRM_TASK_UPDATED = "crm.task.updated";
export const CRM_TASK_COMPLETED = "crm.task.completed";
export const CRM_TASK_REOPENED = "crm.task.reopened";
export const CRM_TASK_ARCHIVED = "crm.task.archived";

/** Every crm.note.* / crm.task.* event. Ids only. */
export type CrmActivityEvent = {
  tenantId: string;
  activityId: string;
  kind: "note" | "task";
  subjectType: "company" | "person" | "deal";
  subjectId: string;
};
