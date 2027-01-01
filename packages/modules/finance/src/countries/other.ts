import { DEFAULT_ACCOUNTS } from "../default-accounts";
import type { CountryRules } from "./index";

/** Every country without rules of its own. */
export const other: CountryRules = {
  checkAddress: (a, need) => need(!a.state, "state", "only in India"),
  checkBooks: () => {},
  fixedAfterIssue: () => [],
  defaultAccounts: DEFAULT_ACCOUNTS,
  defaultTaxRates: [],
};
