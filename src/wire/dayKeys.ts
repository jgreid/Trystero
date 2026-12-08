// Day keys (`YYYY-MM-DD`) for the daily board: stepping days and finding a
// week's Monday on UTC day numbers, so a daylight-saving change never makes a
// day 23 or 25 hours long. Shared by the streak (src/ui/data/dailyStreak.ts,
// on the home screen's path, so kept tiny) and friends boards
// (src/wire/dailyLeague.ts, the Worker too).

export const DAY_MS = 86_400_000;

/** A day key as a UTC day number, so stepping a day never trips over DST. */
export function dayNumber(key: string): number {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
}

/** The key `n` days after `key` (negative: before). */
export function addDays(key: string, n: number): string {
  const t = new Date((dayNumber(key) + n) * DAY_MS);
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
}

/** The Monday of `key`'s week: the weekly table runs Monday to Sunday. */
export function weekStart(key: string): string {
  // Day 0 (1970-01-01) was a Thursday, so Mondays are day 4 mod 7.
  const offset = (((dayNumber(key) - 4) % 7) + 7) % 7;
  return addDays(key, -offset);
}
