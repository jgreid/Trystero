// What a daily result carries into a group chat (src/ui/data/dailyLink.ts):
// the link that names its day by number and deals that day's hand whenever it
// is opened, the day in words, and the tricks as a row of squares. And the
// names at a daily table (src/ui/data/names.ts): the same for everyone, with
// the dailies' villain always on the player's left.

import { describe, expect, it } from 'vitest';
import { tacticianBot } from '../../src/bots/index.js';
import { PYNCHON_NAMES } from '../../src/bots/regulars.js';
import { playOut, standardRngPool } from '../../src/sim/runner.js';
import { hearts } from '../../src/games/hearts.js';
import { spades } from '../../src/games/spades.js';
import { DAILY_LAUNCH } from '../../src/ui/data/dailyBoard.js';
import { DAILY_HANDS, HAND_LAUNCH, dailyHandDeal, resultOf } from '../../src/ui/data/dailyHand.js';
import { dailyLink, dayWords, linkedDay, pointSquares, pointTricks, sideSquares, sideTricks } from '../../src/ui/data/dailyLink.js';
import { DISPATCH_LAUNCH } from '../../src/ui/data/hornDaily.js';
import { DAILY_VILLAIN, dailyNames } from '../../src/ui/data/names.js';
import { addDays } from '../../src/wire/dayKeys.js';
import { roleOf } from '../../src/wire/regulars.js';

const T = tacticianBot;

describe('the link to the same hand', () => {
  const launch = '2026-12-05';
  const today = addDays(launch, 19); // board #20

  it('names the day by its number, after the page’s own address', () => {
    expect(dailyLink('https://x.test/?daily', 19)).toBe('https://x.test/?daily&n=19');
    expect(dailyLink('https://x.test/?daily=hearts', 7)).toBe('https://x.test/?daily=hearts&n=7');
  });

  it('opens the earlier day the number names', () => {
    expect(linkedDay('?daily&n=19', today, launch)).toBe(addDays(launch, 18));
    expect(linkedDay('?daily&n=1', today, launch)).toBe(launch);
    expect(linkedDay('?daily=spades&friends=ABC&n=3', today, launch)).toBe(addDays(launch, 2));
  });

  it('is today’s deal for today’s number, a later one, none or nonsense: nobody plays tomorrow’s hand early', () => {
    for (const search of ['?daily', '?daily&n=20', '?daily&n=21', '?daily&n=999999', '?daily&n=0', '?daily&n=-3', '?daily&n=abc', '?daily&n=1e3', '?daily&n=1234567', '?daily&nn=4']) {
      expect(linkedDay(search, today, launch), search).toBe(today);
    }
  });

  it('counts each daily from its own first day, as its deal does', () => {
    expect(dailyHandDeal(DAILY_HANDS.hearts, linkedDay('?daily=hearts&n=3', '2027-01-10', HAND_LAUNCH)).number).toBe(3);
    expect(DAILY_LAUNCH).toBe('2026-12-05');
    expect(DISPATCH_LAUNCH).toBe('2026-12-14');
  });

  it('says a day in words', () => {
    expect(dayWords('2026-12-22')).toBe('Tuesday 22 December');
    expect(dayWords('2027-01-03')).toBe('Sunday 3 January');
  });
});

describe('the tricks as squares', () => {
  it('draws a side’s tricks green and the others’ white', () => {
    expect(sideSquares('1101')).toBe('🟩🟩⬜🟩');
    expect(pointSquares('0120')).toBe('⬜🟥⬛⬜');
  });

  it('draws nothing for a result stored without them, or with something else in their place', () => {
    for (const bad of [undefined, '', '12', 'x']) expect(sideSquares(bad)).toBe('');
    for (const bad of [undefined, '', '3', '<b>']) expect(pointSquares(bad)).toBe('');
  });

  it('reads a played hand of Spades: one mark a trick, the side’s tricks counted as the result counts them', () => {
    const deal = dailyHandDeal(DAILY_HANDS.spades, '2026-12-20');
    const hand = playOut(spades, [T, T, T, T], deal.hand, standardRngPool(deal.seed));
    const tricks = sideTricks(hand, [0, 2]);
    expect(tricks).toMatch(/^[01]{13}$/);
    const r = resultOf(DAILY_HANDS.spades, deal, hand, [0, 0, 0, 0, 0, 0, 0, 0]);
    expect(r?.tricks).toBe(tricks);
    expect([...tricks].filter((c) => c === '1')).toHaveLength(r?.took ?? -1);
  });

  it('reads a played hand of Hearts: the marks add up to the points taken', () => {
    const deal = dailyHandDeal(DAILY_HANDS.hearts, '2026-12-21');
    const hand = playOut(hearts, [T, T, T, T], deal.hand, standardRngPool(deal.seed));
    for (const seat of [0, 1, 2, 3] as const) {
      const tricks = pointTricks(hearts, hand, seat);
      expect(tricks).toMatch(/^[012]{13}$/);
      // The queen falls once in a hand, so at most one seat holds one black mark.
      expect([...tricks].filter((c) => c === '2').length).toBeLessThanOrEqual(1);
    }
    const all = [0, 1, 2, 3].map((s) => pointTricks(hearts, hand, s as 0 | 1 | 2 | 3)).join('');
    expect([...all].filter((c) => c === '2')).toHaveLength(1);
    expect(resultOf(DAILY_HANDS.hearts, deal, hand, [0, 0, 0, 0, 0, 0, 0, 0])?.tricks).toBe(pointTricks(hearts, hand, 0));
  });
});

describe('the names at a daily table', () => {
  it('are the same for everyone who plays the day’s deal', () => {
    for (const seed of [1, 77, 20261224]) expect(dailyNames(seed)).toEqual(dailyNames(seed));
  });

  it('seat the villain on the player’s left every day, and nowhere else', () => {
    for (let seed = 1; seed <= 600; seed++) {
      const names = dailyNames(seed);
      expect(names[0]).toBe('You');
      expect(names[1]).toBe(DAILY_VILLAIN);
      expect(new Set(names).size).toBe(4);
    }
  });

  it('has a villain who is one of the regulars, and a needler by temperament', () => {
    expect(PYNCHON_NAMES).toContain(DAILY_VILLAIN);
    expect(roleOf(DAILY_VILLAIN).id).toBe('needler');
  });

  it('seats no villain at a table of partners', () => {
    const withOne = Array.from({ length: 600 }, (_, i) => dailyNames(i + 1, false)).filter((n) => n.includes(DAILY_VILLAIN));
    // The draw may still deal the name now and then, as it deals any other.
    expect(withOne.length).toBeLessThan(30);
  });
});
