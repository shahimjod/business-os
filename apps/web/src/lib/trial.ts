const DAY_MS = 86_400_000;

/** Whole days left in a trial, rounding a partial day up; 0 once ended; null when there is no trial. */
export function trialDaysLeft(endsAt: Date | null, now: Date): number | null {
  if (!endsAt) return null;
  return Math.max(0, Math.ceil((endsAt.getTime() - now.getTime()) / DAY_MS));
}
