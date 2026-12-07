// The daily board's streak: how many days in a row you have played it, worked
// out from the results you already keep (`trystero:daily:results`, one per
// day's first, scored play), so there is no second record to drift.
//
// The design goal is a reason to come back, not a chore. Playing counts, not
// winning: a bad day keeps the streak as well as a good one. And a streak
// forgives a life: every 7 days played in a row bank a rest day (up to 2),
// and a missed day spends one instead of ending the streak. Today, not yet
// played, never counts against you. Nothing nags: the streak shows on the
// home screen's daily tile and on the result card, and that is all.
//
// Pure: day keys in, numbers out (dates as `YYYY-MM-DD`, dailyKey). This file
// is on the home screen's path (the daily tile), so it stays small; the result
// card's seven-day strip is in dailyWeek.ts.

/** Days played in a row that bank one rest day. */
export const DAYS_PER_REST = 7;
/** The most rest days a streak can hold. */
export const MAX_RESTS = 2;

import { dayNumber } from '../../wire/dayKeys.js';

/** Where the daily page keeps each day's first, scored result (DailyApp). */
export const DAILY_RESULTS_KEY = 'trystero:daily:results';

/** The date's key, `YYYY-MM-DD` in the player's own time zone. */
export function dailyKey(now: Date): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Each stored day's headline IMPs, read from the page's results (empty when there are none). */
export function playedDays(storage: Pick<Storage, 'getItem'> | null): Record<string, number> {
  try {
    const raw = JSON.parse(storage?.getItem(DAILY_RESULTS_KEY) ?? '{}') as unknown;
    if (typeof raw !== 'object' || raw === null) return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(raw as Record<string, { imps?: unknown }>)) {
      if (typeof v?.imps === 'number') out[k] = v.imps;
    }
    return out;
  } catch {
    return {};
  }
}

export interface Streak {
  /** Days in the current streak (played days; a covered rest day keeps it, adds nothing). */
  readonly current: number;
  readonly best: number;
  /** Rest days banked now. */
  readonly rests: number;
  readonly playedToday: boolean;
  /** Days played, ever. */
  readonly total: number;
  /** Missed days a rest day covered, as day numbers (the week strip draws them). */
  readonly rested: readonly number[];
}

/**
 * The streak as of `today`, from each played day's headline IMPs. Days after
 * today (a clock moved back) are ignored.
 */
export function computeStreak(played: Readonly<Record<string, number>>, today: string): Streak {
  const end = dayNumber(today);
  const days = Object.keys(played)
    .filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k) && dayNumber(k) <= end)
    .map(dayNumber);
  const set = new Set(days);
  const rested: number[] = [];
  let current = 0;
  let best = 0;
  let rests = 0;
  let towardRest = 0;
  if (days.length > 0) {
    for (let d = Math.min(...days); d <= end; d++) {
      if (set.has(d)) {
        current++;
        best = Math.max(best, current);
        if (++towardRest === DAYS_PER_REST) {
          rests = Math.min(MAX_RESTS, rests + 1);
          towardRest = 0;
        }
      } else if (d === end) {
        // Today is still open.
      } else if (current > 0 && rests > 0) {
        rests--;
        rested.push(d);
      } else {
        current = 0;
        rests = 0;
        towardRest = 0;
      }
    }
  }
  return { current, best, rests, playedToday: set.has(end), total: set.size, rested };
}

/** "🔥 6 days in a row" / "" — the streak in a few words, when there is one. */
export function streakText(s: Streak): string {
  if (s.current === 0) return '';
  return `🔥 ${s.current} day${s.current === 1 ? '' : 's'} in a row`;
}
