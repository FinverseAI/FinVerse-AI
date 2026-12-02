/**
 * Market holidays (item: market-backend audit). The backend calendar
 * returns the NSE holiday list, but the UI never rendered it — only
 * the events reached the rail. This helper keeps the upcoming
 * holidays: past holidays are dropped (they are noise on a "coming
 * up" list), and nothing is invented when the list is empty.
 */

export interface MarketHoliday {
  date: string;
  name: string;
}

/** Upcoming holidays from today onward, earliest first. */
export function upcomingHolidays(
  holidays: MarketHoliday[],
  today: string,
): MarketHoliday[] {
  return holidays
    .filter((holiday) => holiday.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date));
}
