import { redirect } from "next/navigation";
import { getBooks, getToday, listAccounts } from "@orbit/module-finance/service";
import { guardFinance } from "@/components/finance/guard";
import { BuiltFor } from "@/components/shell/shown-org";
import { AccountsView } from "./accounts-view";

// Reads the session; instant-navigation validation renders without one and hits the login redirect.
export const instant = false;

export default async function AccountsPage() {
  const { ctx, can } = await guardFinance();
  const books = await getBooks(ctx, {});
  if (!books) redirect("/finance"); // setup, or the "not set up yet" text
  const [accounts, today] = await Promise.all([listAccounts(ctx, {}), getToday(ctx, {})]);
  return (
    <BuiltFor tenantId={ctx.tenantId}>
      <AccountsView accounts={accounts} currency={books.baseCurrency} country={books.country} today={today} canManage={can("finance.books.manage")} />
    </BuiltFor>
  );
}
