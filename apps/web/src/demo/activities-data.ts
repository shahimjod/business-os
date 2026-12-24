// Deterministic demo notes and tasks. Indexes point into COMPANIES, personAt() and DEALS (never archived ones).
// Due dates are days from the tenant's "today" (read from the DB at seed time), so the calendar always has content.
import type { DemoRole } from "./data";

type Author = Exclude<DemoRole, "viewer">;
export type DemoSubject = "company" | "person" | "deal";

export type DemoNote = { subject: DemoSubject; index: number; author: Author; text: string };
export type DemoTask = {
  subject: DemoSubject;
  index: number;
  /** Creates the task; also its owner unless `assignee` is set (needs owner/admin scope). */
  author: Author;
  assignee?: Author;
  title: string;
  /** Days from today; -10..+30. */
  dueInDays: number;
  done?: boolean;
};

const n = (subject: DemoSubject, index: number, author: Author, text: string): DemoNote => ({ subject, index, author, text });
const t = (subject: DemoSubject, index: number, author: Author, title: string, dueInDays: number, extra: Partial<DemoTask> = {}): DemoTask => ({
  subject, index, author, title, dueInDays, ...extra,
});

export const NOTES: DemoNote[] = [
  n("company", 0, "owner", "Met their ops lead at the logistics expo. Interested in live fleet visibility."),
  n("company", 1, "admin", "Cold-chain audits are due in Q1; budget already approved."),
  n("company", 2, "member", "Engineering team prefers self-hosted options. Mention our API."),
  n("company", 3, "owner", "Multi-site practice group, ten clinics. Decision maker is the COO."),
  n("company", 4, "admin", "Currently using spreadsheets for panel monitoring."),
  n("company", 5, "member", "Deal is quoted in EUR. Finance asked for VAT-inclusive quotes."),
  n("company", 6, "owner", "Won two municipal contracts last month, expanding the safety team."),
  n("company", 9, "admin", "Next peak season starts in November; go-live must precede it."),
  n("company", 12, "owner", "Security review required before any integration work."),
  n("company", 13, "member", "Already evaluating two competitors. Follow up weekly."),
  n("person", 0, "owner", "Prefers short emails and a call on Tuesdays."),
  n("person", 1, "admin", "Introduced us to their CFO."),
  n("person", 2, "member", "Champion for the licence rollout. Wants a sandbox account."),
  n("person", 3, "owner", "On leave for a few weeks. Reschedule the call for when they are back."),
  n("person", 4, "admin", "Asked for reference customers in the energy sector."),
  n("person", 6, "member", "Wants the architecture overview shared with their IT team."),
  n("person", 7, "owner", "Main day-to-day contact. Likes concise written follow-ups."),
  n("person", 9, "admin", "Very responsive on chat, slow on email."),
  n("person", 12, "owner", "Needs a business case for approval."),
  n("person", 15, "member", "Left a voicemail, will retry Thursday."),
  n("deal", 2, "member", "Wants to start with a small group of developers before committing."),
  n("deal", 6, "owner", "Pilot site chosen: the Boston depot."),
  n("deal", 9, "owner", "Proposal sent. Two stakeholders still to sign off."),
  n("deal", 10, "admin", "Discount of 5% offered for a two-year commitment."),
  n("deal", 12, "owner", "Proposal sent to their CFO; waiting on feedback before we discuss terms."),
  n("deal", 12, "owner", "Procurement asked for a security questionnaire."),
  n("deal", 13, "admin", "Negotiation: they want the migration included in the price."),
  n("deal", 15, "owner", "Verbal yes. Contract goes out this week."),
  n("deal", 17, "owner", "Won. Kick-off scheduled with the onboarding team."),
  n("deal", 20, "member", "Chose a competitor with an existing relationship. Revisit next month."),
];

export const TASKS: DemoTask[] = [
  // Completed (8): due dates in the past.
  t("company", 0, "owner", "Send intro deck", -10, { done: true }),
  t("company", 2, "member", "Share API documentation", -8, { done: true }),
  t("person", 1, "admin", "Book discovery call", -7, { done: true }),
  t("person", 6, "member", "Send architecture overview", -5, { done: true }),
  t("deal", 0, "owner", "Qualify budget and timeline", -6, { done: true }),
  t("deal", 9, "owner", "Send proposal", -4, { done: true }),
  t("deal", 15, "admin", "Prepare contract draft", -3, { done: true, assignee: "owner" }),
  t("deal", 17, "owner", "Schedule kick-off", -2, { done: true }),
  // Overdue (4): open, due before today.
  t("company", 1, "admin", "Confirm audit dates", -6),
  t("person", 3, "owner", "Confirm return date and reschedule call", -4),
  t("deal", 12, "owner", "Return the security questionnaire", -2),
  t("deal", 2, "member", "Confirm the starting group size", -1),
  // Open (12): today to +30.
  t("company", 3, "owner", "Plan the multi-site rollout workshop", 0),
  t("company", 12, "owner", "Schedule security review", 2),
  t("company", 5, "member", "Prepare VAT-inclusive quote", 3),
  t("person", 4, "admin", "Collect energy-sector references", 5),
  t("person", 7, "owner", "Walk through the lab inventory process", 7, { assignee: "member" }),
  t("person", 12, "owner", "Write the business case", 9),
  t("deal", 6, "owner", "Visit the Boston depot", 11),
  t("deal", 10, "admin", "Send revised pricing", 14),
  t("deal", 13, "admin", "Scope the migration work", 18, { assignee: "member" }),
  t("deal", 9, "owner", "Follow up on stakeholder sign-off", 21),
  t("company", 13, "member", "Weekly competitor check-in", 25),
  t("deal", 20, "member", "Reopen the conversation", 30),
];
