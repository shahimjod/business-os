import { redirect } from "next/navigation";
import { ValidationError } from "@orbit/core";
import { getBooks, listJournal } from "@orbit/module-finance/service";
import { guardFinance } from "@/components/finance/guard";
import { JournalView } from "./journal-view";

// Reads the session; instant-navigation validation renders without one and hits the login redirect.
export const instant = false;

export default async function JournalPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ctx } = await guardFinance();
  if (!(await getBooks(ctx, {}))) redirect("/finance"); // setup, or the "not set up yet" text
  const { cursor } = await searchParams;
  const page = await listJournal(ctx, { cursor }).catch((e: unknown) => {
    if (e instanceof ValidationError) redirect("/finance/journal"); // a cursor from an old or edited link
    throw e;
  });
  return <JournalView items={page.items} nextCursor={page.nextCursor} first={!cursor} />;
}
