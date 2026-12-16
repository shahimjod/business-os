export const ORG_TENANT_CREATED = "org.tenant.created";
export type OrgTenantCreated = { tenantId: string; name: string; slug: string; ownerUserId: string };

export * from "./members/events";
export * from "./settings/events";
