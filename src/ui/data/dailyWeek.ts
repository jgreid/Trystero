// The result card's seven-day strip for the daily board: one mark per day,
// oldest first, ending today. Split from dailyStreak.ts so the home screen's
// chunk doesn't carry it.

import { addDays, dayNumber } from '../../wire/dayKeys.js';
import type { Streak } from './dailyStreak.js';

export type DayMark = 'good' | 'close' | 'under' | 'rest' | 'missed' | 'today';

/** How a day's headline IMPs read on the strip (the same cut as `verdict`). */
export function markFor(imps: number): 'good' | 'close' | 'under' {
  return imps > 0 ? 'good' : imps >= -2 ? 'close' : 'under';
}

/** The last seven days, oldest first, ending `today`. */
export function weekMarks(played: Readonly<Record<string, number>>, today: string, streak: Streak): DayMark[] {
  const rested = new Set(streak.rested);
  const end = dayNumber(today);
  const out: DayMark[] = [];
  for (let i = 6; i >= 0; i--) {
    const imps = played[addDays(today, -i)];
    out.push(imps !== undefined ? markFor(imps) : i === 0 ? 'today' : rested.has(end - i) ? 'rest' : 'missed');
  }
  return out;
}
