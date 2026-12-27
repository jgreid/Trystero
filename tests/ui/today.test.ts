// The home screen's Today band (src/ui/data/today.ts): which of the day's puzzles are played and how they went,
// read from what the daily pages keep, and one streak for the set (a day counts when either puzzle was played).
import { describe, expect, it } from 'vitest';
import { DAILY_RESULTS_KEY } from '../../src/ui/data/dailyStreak.js';
import { DISPATCH_RESULTS_KEY } from '../../src/ui/data/hornDaily.js';
import { LOT_RESULTS_KEY, todaysPuzzles } from '../../src/ui/data/today.js';

const store = (boards: unknown, lots: unknown) => ({
  getItem: (k: string) => (k === DAILY_RESULTS_KEY ? JSON.stringify(boards) : k === LOT_RESULTS_KEY ? JSON.stringify(lots) : null),
});
const TODAY = '2026-12-20';

describe("today's puzzles", () => {
  it('reads the lot from the key the dispatch page writes', () => {
    expect(LOT_RESULTS_KEY).toBe(DISPATCH_RESULTS_KEY);
  });

  it('offers both puzzles, unplayed and without a streak, to a first visit', () => {
    for (const storage of [null, store({}, {}), { getItem: () => '{not json' }, { getItem: () => 'null' }]) {
      const t = todaysPuzzles(storage, TODAY);
      expect(t.puzzles.map((p) => [p.href, p.label, p.result])).toEqual([
        ['?daily', "Today's Bridge board", null],
        ['?daily=horn', "Today's Muted Horn lot", null],
      ]);
      expect(t.streak.current).toBe(0);
    }
  });

  it("says how today's went, and nothing of another day's", () => {
    const t = todaysPuzzles(store({ [TODAY]: { imps: 3.2 }, '2026-12-19': { imps: -5 } }, { '2026-12-19': { delivered: 1 } }), TODAY);
    expect(t.puzzles.map((p) => p.result)).toEqual(['+3.2 IMPs', null]);
  });

  it('words every result', () => {
    const board = (imps: number) => todaysPuzzles(store({ [TODAY]: { imps } }, {}), TODAY).puzzles[0]!.result;
    expect([board(-1), board(0), board(1), board(-4.5)]).toEqual(['−1 IMP', '0 IMPs', '+1 IMP', '−4.5 IMPs']);
    const lot = (delivered: number | null) => todaysPuzzles(store({}, { [TODAY]: { delivered } }), TODAY).puzzles[1]!.result;
    expect([lot(1), lot(2), lot(3), lot(null)]).toEqual(['In 1 try', 'In 2 tries', 'In 3 tries', 'Returned']);
  });

  it('counts a day for the streak when either puzzle was played', () => {
    // The board on the 18th, the lot on the 19th, both today: three days in a row, though neither puzzle has three.
    const t = todaysPuzzles(store({ '2026-12-18': { imps: 1 }, [TODAY]: { imps: 0 } }, { '2026-12-19': { delivered: null }, [TODAY]: { delivered: 2 } }), TODAY);
    expect(t.streak.current).toBe(3);
    expect(t.streak.playedToday).toBe(true);
    expect(t.puzzles.every((p) => p.result !== null)).toBe(true);
  });

  it('keeps yesterday\'s streak while today waits, and counts no day missed', () => {
    const t = todaysPuzzles(store({ '2026-12-19': { imps: 1 } }, { '2026-12-18': { delivered: 1 } }), TODAY);
    expect(t.streak.current).toBe(2);
    expect(t.puzzles.every((p) => p.result === null)).toBe(true);
    expect(todaysPuzzles(store({ '2026-12-01': { imps: 1 } }, {}), TODAY).streak.current).toBe(0);
  });
});
