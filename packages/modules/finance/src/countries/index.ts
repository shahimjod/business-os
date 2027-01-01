import type { FinanceAddress, financeSettings } from "@orbit/db";
import type { ensureTaxRate } from "@orbit/module-org/service";
import type { DefaultAccount } from "../default-accounts";
import { india } from "./in";
import { other } from "./other";
import { saudiArabia } from "./sa";

/** Names a wrong field, unless `ok`. */
export type Need = (ok: unknown, path: string, message: string) => void;
/** The row as it will be saved, and the statement that the company has no tax registration (India). */
export type BooksValues = Omit<typeof financeSettings.$inferInsert, "tenantId"> & { notRegistered?: boolean };

/** Everything that differs between countries. The rest of the module calls these and never asks for a country itself. */
export type CountryRules = {
  /** The parts of an address that street, city and country leave open. */
  checkAddress(address: FinanceAddress, need: Need): void;
  checkBooks(books: BooksValues, need: Need): void;
  /** The changed fields that must stay as they are once a document was issued. */
  fixedAfterIssue(before: BooksValues, after: BooksValues): string[];
  /** Books only change to a country with the same list, because accounts cannot be exchanged later. */
  defaultAccounts: DefaultAccount[];
  defaultTaxRates: Parameters<typeof ensureTaxRate>[1][];
};

const RULES = new Map<string, CountryRules>([["IN", india], ["SA", saudiArabia]]);
export const countryRules = (country: string): CountryRules => RULES.get(country) ?? other;
