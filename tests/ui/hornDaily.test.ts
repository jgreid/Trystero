// The daily dispatch's pure half (src/ui/data/hornDaily.ts): one lot of The
// Muted Horn per date for everyone, the weekday's circuit and the seven-week
// walk through the forty-nine lots, the recorded picks, the words for a
// result, the share line (which gives nothing of the deal away) and the days
// the streak counts.

import { describe, expect, it } from 'vitest';
import { computeStreak } from '../../src/ui/data/dailyStreak.js';
import {
  PICKS,
  PICKS_FROM,
  TRIES,
  dailyDispatch,
  dispatchAt,
  dispatchDays,
  dispatchLot,
  dispatchShareLine,
  resultWords,
  tryMarks,
  type DispatchResult,
} from '../../src/ui/data/hornDaily.js';
import { addDays } from '../../src/wire/dayKeys.js';

const MONDAY = '2026-12-14';
const cardsOf = (key: string) => dailyDispatch(key).hand.hands.map((h) => h.map((c) => c.id).sort().join(',')).join('|');
const result = (over: Partial<DispatchResult> = {}): DispatchResult => ({ key: MONDAY, number: 1, lot: 4, lotName: 'The lunch counter', delivered: 1, ordersMet: 3, orders: 3, ...over });

describe('dispatchLot', () => {
  it('takes the circuit from the weekday: Monday the first, Sunday the seventh', () => {
    for (let week = 0; week < 10; week++) {
      for (let day = 0; day < 7; day++) {
        const lot = dispatchLot(addDays(MONDAY, week * 7 + day));
        expect(Math.floor((lot - 1) / 7)).toBe(day);
      }
    }
  });

  it('walks every lot in seven weeks, Lost property (44) apart, which Lot 49 stands in for', () => {
    const seen = new Set<number>();
    for (let d = 0; d < 49; d++) seen.add(dispatchLot(addDays(MONDAY, d)));
    expect(seen.has(44)).toBe(false);
    expect(seen.size).toBe(48);
    // The same lots come round again seven weeks on.
    expect(dispatchLot(addDays(MONDAY, 49))).toBe(dispatchLot(MONDAY));
  });

  it('holds before the launch too (a clock set back)', () => {
    const lot = dispatchLot('2026-11-30');
    expect(lot).toBeGreaterThanOrEqual(1);
    expect(lot).toBeLessThanOrEqual(7);
  });
});

describe('dailyDispatch', () => {
  it('deals the same cards and orders for the same date, and other cards on other dates', () => {
    expect(cardsOf('2026-12-16')).toBe(cardsOf('2026-12-16'));
    expect(dailyDispatch('2026-12-16').hand.coop?.tasks).toEqual(dailyDispatch('2026-12-16').hand.coop?.tasks);
    const week = Array.from({ length: 7 }, (_, d) => addDays(MONDAY, d));
    expect(new Set(week.map(cardsOf)).size).toBe(7);
  });

  it('numbers the days from the launch and opens on the briefing of the date\'s lot at a table of four', () => {
    const first = dailyDispatch(MONDAY);
    expect(first.number).toBe(1);
    expect(dailyDispatch(addDays(MONDAY, 9)).number).toBe(10);
    expect(first.circuit).toBe('First round');
    expect(first.hand.phase.kind).toBe('briefing');
    expect(first.hand.coop?.stage).toBe(first.lot.lot);
    expect(first.hand.hands.map((h) => h.length)).toEqual([10, 10, 10, 10]);
    expect(first.match.targetScore).toBe(1);
  });

  it('deals the recorded pick for the date, and the first deal past the record\'s end', () => {
    expect(PICKS).toMatch(/^\d+$/);
    // The record reaches at least a year past its first day.
    expect(PICKS.length).toBeGreaterThanOrEqual(365);
    const at = PICKS.search(/[1-9]/);
    expect(at).toBeGreaterThanOrEqual(0);
    const key = addDays(PICKS_FROM, at);
    expect(dailyDispatch(key).seed).toBe(dispatchAt(key, Number(PICKS[at])).seed);
    expect(dailyDispatch(key).seed).not.toBe(dispatchAt(key, 0).seed);
    const beyond = addDays(PICKS_FROM, PICKS.length);
    expect(dailyDispatch(beyond).seed).toBe(dispatchAt(beyond, 0).seed);
    const before = addDays(PICKS_FROM, -1);
    expect(dailyDispatch(before).seed).toBe(dispatchAt(before, 0).seed);
  });
});

describe('the result in words', () => {
  it('says which try delivered, or that none did', () => {
    expect(resultWords(result())).toBe('Delivered at the first try');
    expect(resultWords(result({ delivered: 3 }))).toBe('Delivered at the third try');
    expect(resultWords(result({ delivered: null }))).toBe('Returned to sender');
  });

  it('marks a try a place: failed, delivered, not needed', () => {
    expect(tryMarks(result())).toBe('✉··');
    expect(tryMarks(result({ delivered: 2 }))).toBe('✗✉·');
    expect(tryMarks(result({ delivered: null }))).toBe('✗✗✗');
    expect(tryMarks(result())).toHaveLength(TRIES);
  });

  it('shares the lot and the tries, no card, and a streak of two days or more', () => {
    const streak = { current: 3, best: 3, rests: 0, playedToday: true, total: 3, rested: [] };
    const line = dispatchShareLine(result({ delivered: 2 }), 'https://x.test/?daily=horn', streak);
    expect(line).toBe('Trystero daily dispatch #1, lot 4 “The lunch counter”: ✗✉· delivered at the second try. 🔥 3 days in a row. https://x.test/?daily=horn');
    expect(line).not.toMatch(/[♠♥♦♣]|Horn [IV]/);
    expect(dispatchShareLine(result({ delivered: null, ordersMet: 2 }), 'u', { ...streak, current: 1 })).toBe(
      'Trystero daily dispatch #1, lot 4 “The lunch counter”: ✗✗✗ returned to sender, 2 of 3 orders met. u',
    );
  });
});

describe('dispatchDays', () => {
  it('gives the streak a day for each stored result, delivered or not, and drops what is not one', () => {
    const days = dispatchDays({ [MONDAY]: result(), '2026-12-15': result({ key: '2026-12-15', delivered: null }), junk: {} as DispatchResult });
    expect(days).toEqual({ [MONDAY]: 1, '2026-12-15': 0 });
    // Playing counts, not delivering: two days in a row.
    expect(computeStreak(days, '2026-12-15').current).toBe(2);
    expect(dispatchDays(null)).toEqual({});
  });
});
