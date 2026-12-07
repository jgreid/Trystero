// The daily board's streak (src/ui/data/dailyStreak.ts) and day keys
// (src/wire/dayKeys.ts): days in a row from the stored results, a rest day
// banked per 7 days played (up to 2) that covers a missed day, today never
// counting against you, the seven-day strip (dailyWeek.ts), Monday week starts, day steps
// across DST, the home tile's line, and the share line's streak.

import { describe, expect, it } from 'vitest';
import { computeStreak, DAILY_RESULTS_KEY, playedDays, streakText } from '../../src/ui/data/dailyStreak.js';
import { weekMarks } from '../../src/ui/data/dailyWeek.js';

const week = (played: Record<string, number>, today: string) => weekMarks(played, today, computeStreak(played, today));
import { addDays, weekStart } from '../../src/wire/dayKeys.js';
import { dailyTileText } from '../../src/ui/components/WelcomeModal/PickerStage.js';
import { shareLine, type DailyResult } from '../../src/ui/data/dailyBoard.js';

/** `n` consecutive played days ending on `last`, each worth `imps`. */
function run(last: string, n: number, imps = 1): Record<string, number> {
  const out: Record<string, number> = {};
  for (let i = 0; i < n; i++) out[addDays(last, -i)] = imps;
  return out;
}

describe('day keys', () => {
  it('steps days across month, year and DST boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(addDays('2027-03-14', 1)).toBe('2027-03-15'); // US DST starts on the 14th
    expect(addDays('2027-11-07', -1)).toBe('2027-11-06');
  });

  it('finds the Monday of a week', () => {
    expect(weekStart('2026-12-07')).toBe('2026-12-07'); // a Monday
    expect(weekStart('2026-12-13')).toBe('2026-12-07'); // Sunday
    expect(weekStart('2026-12-06')).toBe('2026-11-30');
  });
});

describe('computeStreak', () => {
  const today = '2026-12-20';

  it('is empty with no results', () => {
    const s = computeStreak({}, today);
    expect(s).toMatchObject({ current: 0, best: 0, rests: 0, playedToday: false, total: 0 });
    expect(week({}, today)).toEqual(['missed', 'missed', 'missed', 'missed', 'missed', 'missed', 'today']);
    expect(streakText(s)).toBe('');
  });

  it('counts days in a row, and today unplayed does not break it', () => {
    expect(computeStreak(run(today, 3), today)).toMatchObject({ current: 3, playedToday: true });
    const yesterday = computeStreak(run(addDays(today, -1), 3), today);
    expect(yesterday).toMatchObject({ current: 3, playedToday: false });
    expect(week(run(addDays(today, -1), 3), today).at(-1)).toBe('today');
    expect(streakText(yesterday)).toBe('🔥 3 days in a row');
  });

  it('counts playing, not winning', () => {
    expect(computeStreak(run(today, 4, -12), today).current).toBe(4);
  });

  it('ends on a missed day with no rest day saved', () => {
    const played = { ...run(addDays(today, -3), 4), [today]: 2 };
    const s = computeStreak(played, today);
    expect(s).toMatchObject({ current: 1, best: 4, total: 5 });
    expect(week(played, today).slice(-3)).toEqual(['missed', 'missed', 'good']);
  });

  it('banks a rest day per 7 days and spends it on a miss', () => {
    // 7 days, a miss, then today: the rest day covers the miss.
    const played = { ...run(addDays(today, -2), 7), [today]: 0 };
    const s = computeStreak(played, today);
    expect(s).toMatchObject({ current: 8, rests: 0 });
    expect(week(played, today).slice(-2)).toEqual(['rest', 'close']);
    // Two misses in a row with one rest: the streak ends.
    const two = computeStreak({ ...run(addDays(today, -3), 7), [today]: 0 }, today);
    expect(two.current).toBe(1);
  });

  it('holds at most two rest days', () => {
    expect(computeStreak(run(today, 21), today).rests).toBe(2);
    expect(computeStreak(run(today, 14), today).rests).toBe(2);
    expect(computeStreak(run(today, 13), today).rests).toBe(1);
  });

  it('marks the week by result and ignores days after today', () => {
    const played = { [today]: -5, [addDays(today, -1)]: -1, [addDays(today, -2)]: 3, [addDays(today, 1)]: 4 };
    const s = computeStreak(played, today);
    expect(week(played, today).slice(-3)).toEqual(['good', 'close', 'under']);
    expect(s.total).toBe(3);
  });
});

describe('stored results', () => {
  it('reads each day’s headline IMPs and survives junk', () => {
    const storage = { getItem: () => JSON.stringify({ '2026-12-05': { imps: 2.5 }, bad: { imps: 'x' } }) };
    expect(playedDays(storage)).toEqual({ '2026-12-05': 2.5 });
    expect(playedDays({ getItem: () => '{not json' })).toEqual({});
    expect(playedDays(null)).toEqual({});
  });
});

describe('the home tile and the share line', () => {
  it('pitches until the first play, then shows the streak without nagging', () => {
    const store = new Map<string, string>();
    const fake = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
    Object.defineProperty(globalThis, 'window', { value: { localStorage: fake }, configurable: true });
    try {
      const now = new Date(2026, 11, 20, 12);
      expect(dailyTileText(now)).toContain('One deal for everyone');
      store.set(DAILY_RESULTS_KEY, JSON.stringify({ '2026-12-18': { imps: 1 }, '2026-12-19': { imps: -3 } }));
      expect(dailyTileText(now)).toBe("🔥 2 days in a row. Today's deal is waiting.");
      store.set(DAILY_RESULTS_KEY, JSON.stringify({ '2026-12-19': { imps: 1 }, '2026-12-20': { imps: 1 } }));
      expect(dailyTileText(now)).toBe('🔥 2 days in a row. A new deal at midnight.');
      store.set(DAILY_RESULTS_KEY, JSON.stringify({ '2026-12-01': { imps: 1 } }));
      expect(dailyTileText(now)).not.toMatch(/miss|lost|broke/i);
    } finally {
      if (original) Object.defineProperty(globalThis, 'window', original);
      else delete (globalThis as { window?: unknown }).window;
    }
  });

  it('adds a streak of two or more to the share line', () => {
    const r: DailyResult = {
      key: '2026-12-20', number: 16, contract: '4♠ by S', result: '=', nsScore: 420, parNs: 420, parContracts: ['4S-NS'], imps: 0,
    };
    const today = '2026-12-20';
    expect(shareLine(r, 'u', computeStreak(run(today, 1), today))).not.toContain('🔥');
    expect(shareLine(r, 'u', computeStreak(run(today, 5), today))).toContain('(matched par). 🔥 5 days in a row. u');
    expect(shareLine(r, 'u')).toBe(shareLine(r, 'u', undefined));
  });
});
