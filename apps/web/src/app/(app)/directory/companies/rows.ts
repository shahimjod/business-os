import type { CompanyViewQuery } from "@orbit/module-directory/service";

export type ListView = CompanyViewQuery;

/** The slice of a company the list renders; dates are ISO strings so they cross the server/client boundary. */
export type CompanyRow = {
  id: string;
  name: string;
  domain: string | null;
  industry: string | null;
  ownerId: string;
  createdAt: string;
  archived: boolean;
  canChange: boolean;
};

export const toRow = (c: {
  id: string;
  name: string;
  domain: string | null;
  industry: string | null;
  ownerId: string;
  createdAt: Date;
  archivedAt: Date | null;
  canChange: boolean;
}): CompanyRow => ({
  id: c.id,
  name: c.name,
  domain: c.domain,
  industry: c.industry,
  ownerId: c.ownerId,
  createdAt: c.createdAt.toISOString(),
  archived: c.archivedAt !== null,
  canChange: c.canChange,
});
