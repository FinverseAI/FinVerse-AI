/**
 * Week 6 (21 Dec 2026): occurrence dates for recurring transactions.
 *
 * Occurrence n is always computed from the START date, never from the
 * previous occurrence, so a rule on the 31st goes 31 Jan, 28 Feb,
 * 31 Mar (not 28 Mar onward), and a yearly rule on 29 Feb lands on
 * 28 Feb in non-leap years and 29 Feb again in the next leap year.
 * Dates are plain YYYY-MM-DD keys in UTC, so no timezone shifts them.
 */
export type Frequency = 'weekly' | 'monthly' | 'yearly';

export const FREQUENCIES: readonly Frequency[] = [
  'weekly',
  'monthly',
  'yearly',
];

/** Safety cap on occurrences added in one catch-up for one rule. */
export const MAX_OCCURRENCES_PER_CATCH_UP = 400;

const DAY_MS = 86_400_000;

function parts(key: string) {
  const [y, m, d] = key.split('-').map(Number);
  return { y, m: m - 1, d };
}

function key(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function clampedDay(year: number, month: number, day: number): Date {
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(day, last)));
}

/** The n-th occurrence (n = 0 is the start date). */
export function occurrence(
  start: string,
  frequency: Frequency,
  n: number,
): string {
  const { y, m, d } = parts(start);
  if (frequency === 'weekly')
    return key(new Date(Date.UTC(y, m, d) + n * 7 * DAY_MS));
  if (frequency === 'monthly') return key(clampedDay(y, m + n, d));
  return key(clampedDay(y + n, m, d));
}

/** A lower bound on the index of the first occurrence on or after `from`. */
function startIndex(start: string, frequency: Frequency, from: string): number {
  if (from <= start) return 0;
  const a = parts(start);
  const b = parts(from);
  if (frequency === 'weekly') {
    const days = (Date.UTC(b.y, b.m, b.d) - Date.UTC(a.y, a.m, a.d)) / DAY_MS;
    return Math.max(0, Math.floor(days / 7) - 1);
  }
  if (frequency === 'monthly')
    return Math.max(0, (b.y - a.y) * 12 + (b.m - a.m) - 1);
  return Math.max(0, b.y - a.y - 1);
}

/**
 * Every occurrence in [from, to], in order, at most `limit` of them.
 * `next` is the first occurrence after the last one returned (or after
 * `to` when none were cut off by the limit).
 */
export function occurrencesBetween(
  start: string,
  frequency: Frequency,
  from: string,
  to: string,
  limit = MAX_OCCURRENCES_PER_CATCH_UP,
): { dates: string[]; next: string } {
  const dates: string[] = [];
  let n = startIndex(start, frequency, from);
  let date = occurrence(start, frequency, n);
  while (date < from) date = occurrence(start, frequency, ++n);
  while (date <= to && dates.length < limit) {
    dates.push(date);
    date = occurrence(start, frequency, ++n);
  }
  return { dates, next: date };
}

/** The first occurrence on or after `from`. */
export function firstOnOrAfter(
  start: string,
  frequency: Frequency,
  from: string,
): string {
  return occurrencesBetween(start, frequency, from, '9999-12-31', 1).dates[0];
}

/** Today's date in India time, as YYYY-MM-DD. */
export function todayIstKey(now: Date = new Date()): string {
  return key(new Date(now.getTime() + 5.5 * 3_600_000));
}
