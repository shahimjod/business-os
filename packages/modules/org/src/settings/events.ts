export const ORG_SETTINGS_UPDATED = "org.settings.updated";
export const ORG_CURRENCY_ENABLED = "org.currency.enabled";
export const ORG_CURRENCY_DISABLED = "org.currency.disabled";
export const ORG_TAX_RATE_CREATED = "org.tax_rate.created";
export const ORG_TAX_RATE_UPDATED = "org.tax_rate.updated";
export const ORG_TAX_RATE_ARCHIVED = "org.tax_rate.archived";
export const ORG_TAX_RATE_RESTORED = "org.tax_rate.restored";

export type OrgSettingsUpdated = { tenantId: string; changed: string[] };
export type OrgCurrencyToggled = { tenantId: string; code: string };
export type OrgTaxRateEvent = { tenantId: string; taxRateId: string };
