// The daily hand's pure half (src/ui/data/dailyHand.ts) and its field: one deal
// of Hearts and one of Spades per date for everyone, Hearts' pass turning
// through the week, the standing against the field's tables (fewer points win
// at Hearts, more at Spades), the words and the row of scores on the result
// card, the share line (which gives nothing of the deal away), the days the
// streak counts, and the field itself: the same for the same deal, a bot in
// the player's chair at each table, played through the other-table protocol.

import { describe, expect, it } from 'vitest';
import '../../src/bots/allBotKits.js';
import { BOTS } from '../../src/bots/index.js';
import type { HandState } from '../../src/core/types.js';
import { chairFieldResult } from '../../src/sim/runner.js';
import { computeStreak } from '../../src/ui/data/dailyStreak.js';
import {
  DAILY_HANDS,
  FIELD_CHAIRS,
  HOUSE,
  dailyHandDeal,
  dailyHandFromSearch,
  fieldRow,
  handDays,
  handShareLine,
  margin,
  markText,
  playedWords,
  resultOf,
  standing,
  standingWords,
  tiedWords,
  type DailyHandResult,
} from '../../src/ui/data/dailyHand.js';
import { runReferenceRequest } from '../../src/ui/workers/referenceProtocol.js';
import { addDays } from '../../src/wire/dayKeys.js';

const { hearts, spades } = DAILY_HANDS;
const DAY = '2026-12-18';
const cardsOf = (h: HandState) => h.hands.map((s) => s.map((c) => c.id).sort().join(',')).join('|');
const result = (over: Partial<DailyHandResult> = {}): DailyHandResult => ({ key: DAY, number: 1, score: 6, beaten: 5, tied: 0, field: [3, 4, 5, 9, 10, 11, 25, 26], ...over });

describe('dailyHandDeal', () => {
  it('deals the same cards for the same date, other cards the next day, and other cards for the other game', () => {
    expect(cardsOf(dailyHandDeal(hearts, DAY).hand)).toBe(cardsOf(dailyHandDeal(hearts, DAY).hand));
    expect(cardsOf(dailyHandDeal(hearts, addDays(DAY, 1)).hand)).not.toBe(cardsOf(dailyHandDeal(hearts, DAY).hand));
    expect(cardsOf(dailyHandDeal(spades, DAY).hand)).not.toBe(cardsOf(dailyHandDeal(hearts, DAY).hand));
  });

  it('numbers the days from 1 at the launch', () => {
    expect(dailyHandDeal(hearts, DAY).number).toBe(1);
    expect(dailyHandDeal(spades, addDays(DAY, 30)).number).toBe(31);
  });

  it('turns Hearts through its passes: three days with a pass, then a day that holds', () => {
    const kinds = [0, 1, 2, 3, 4].map((d) => dailyHandDeal(hearts, addDays(DAY, d)).hand.phase.kind);
    expect(kinds).toEqual(['passing', 'passing', 'passing', 'playing', 'passing']);
    const to = [0, 1, 2].map((d) => {
      const p = dailyHandDeal(hearts, addDays(DAY, d)).hand.phase;
      return p.kind === 'passing' ? p.pass.direction : null;
    });
    expect(new Set(to).size).toBe(3);
  });

  it('opens Spades on the bidding, the deal moving round the table', () => {
    expect(dailyHandDeal(spades, DAY).hand.phase.kind).toBe('bidding');
    expect(new Set([0, 1, 2, 3].map((d) => dailyHandDeal(spades, addDays(DAY, d)).hand.dealer)).size).toBe(4);
  });
});

describe('dailyHandFromSearch', () => {
  it('reads the game from the page query', () => {
    expect(dailyHandFromSearch('?daily=hearts')).toBe('hearts');
    expect(dailyHandFromSearch('?x=1&daily=spades')).toBe('spades');
    expect(dailyHandFromSearch('?daily')).toBeNull();
    expect(dailyHandFromSearch('?daily=horn')).toBeNull();
  });
});

describe('standing', () => {
  it('counts fewer points as better at Hearts and more as better at Spades', () => {
    expect(standing(6, [3, 26, 6, 9], true)).toEqual({ beaten: 2, tied: 1, tables: 4, field: [3, 6, 9, 26] });
    expect(standing(80, [120, -100, 80, 41], false)).toEqual({ beaten: 2, tied: 1, tables: 4, field: [120, 80, 41, -100] });
  });

  it('gives one figure for the streak: above nought when more tables were beaten than lost to', () => {
    expect(margin({ beaten: 8, tied: 0, tables: 8 })).toBe(4);
    expect(margin({ beaten: 3, tied: 2, tables: 8 })).toBe(0);
    expect(margin({ beaten: 0, tied: 0, tables: 8 })).toBe(-4);
  });
});

describe('the words', () => {
  it('says what the player did in the game’s own terms', () => {
    expect(playedWords(hearts, result())).toBe('You took 6 points');
    expect(playedWords(hearts, result({ score: 1 }))).toBe('You took 1 point');
    expect(playedWords(hearts, result({ score: 0 }))).toBe('You took no points');
    expect(playedWords(hearts, result({ score: 0, moon: true }))).toBe('You shot the moon');
    expect(playedWords(spades, result({ score: 71, bid: 7, took: 8 }))).toBe('Your side bid 7 and took 8: +71');
    expect(playedWords(spades, result({ score: -100, bid: 10, took: 8 }))).toBe('Your side bid 10 and took 8: −100');
  });

  it('heads the card with the tables beaten', () => {
    expect(standingWords(result())).toBe('Beat 5 of 8 tables');
    expect(standingWords(result({ beaten: 8 }))).toBe('Beat all 8 tables');
    expect(standingWords(result({ beaten: 0, tied: 8 }))).toBe('Level with all 8 tables');
    expect(tiedWords(result({ tied: 2 }))).toBe('level with 2');
    expect(tiedWords(result())).toBe('');
  });

  it('shares a line with the result and no card in it', () => {
    const streak = computeStreak({ [addDays(DAY, -1)]: 1, [DAY]: 1 }, DAY);
    const line = handShareLine(hearts, result({ tied: 1, beaten: 4 }), 'https://x.test/?daily=hearts', streak);
    expect(line).toBe('Trystero hearts #1: beat 4 of 8 tables, level with 1\ntook 6 points\n🔥 2 days in a row.\nSame deal: https://x.test/?daily=hearts');
    // The tricks as squares: red took hearts, black the queen of spades; green the side's tricks at Spades.
    expect(handShareLine(hearts, result({ score: 15, tricks: '0010000200010' }), 'u')).toBe(
      'Trystero hearts #1: beat 5 of 8 tables\n⬜⬜🟥⬜⬜⬜⬜⬛⬜⬜⬜🟥⬜ took 15 points\nSame deal: u',
    );
    expect(handShareLine(spades, result({ score: 71, bid: 7, took: 8, tricks: '1101100110110' }), 'u')).toBe(
      'Trystero spades #1: beat 5 of 8 tables\n🟩🟩⬜🟩🟩⬜⬜🟩🟩⬜🟩🟩⬜ bid 7 and took 8: +71\nSame deal: u',
    );
    expect(line).not.toMatch(/[♠♥♦♣]/);
  });
});

describe('fieldRow', () => {
  it('puts the player’s score in its place, ahead of the tables it tied', () => {
    expect(fieldRow(hearts, { score: 5, field: [9, 5, 3, 26] }).map((m) => (m.you ? `[${m.score}]` : String(m.score)))).toEqual(['3', '[5]', '5', '9', '26']);
    expect(fieldRow(spades, { score: -100, field: [80, 120, -27] }).map((m) => (m.you ? `[${m.score}]` : String(m.score)))).toEqual(['120', '80', '-27', '[-100]']);
  });

  it('writes Hearts’ points bare and Spades’ scores signed', () => {
    expect(markText(hearts, 13)).toBe('13');
    expect(markText(spades, 71)).toBe('+71');
    expect(markText(spades, -100)).toBe('−100');
  });
});

describe('handDays', () => {
  it('gives the streak each stored day, and drops what is not a result', () => {
    const days = handDays({ [DAY]: result(), junk: { key: 'junk' } as unknown as DailyHandResult });
    expect(days).toEqual({ [DAY]: 1 });
    expect(computeStreak(days, DAY).current).toBe(1);
    expect(handDays(null)).toEqual({});
  });
});

describe('the field', () => {
  // Standards for speed: the page seats Experts (HOUSE), which play the same way through the same code.
  const lineup = [BOTS.tactician!, BOTS.tactician!, BOTS.tactician!, BOTS.tactician!];
  const chairs = [BOTS.novice!, BOTS.tactician!, BOTS.tactician!];

  it('plays one table per chair, the same every time for the same deal', () => {
    for (const spec of [hearts, spades]) {
      const dealt = dailyHandDeal(spec, DAY).hand;
      const a = chairFieldResult(spec.def, lineup, chairs, dealt);
      const b = chairFieldResult(spec.def, lineup, chairs, dealt);
      expect(a.field).toHaveLength(3);
      expect(a).toEqual(b);
      expect(a.field!.map((t) => t.label)).toEqual(['novice', 'tactician', 'tactician']);
    }
  });

  it('scores a finished hand against it', () => {
    const deal = dailyHandDeal(hearts, addDays(DAY, 3));
    const field = chairFieldResult(hearts.def, lineup, chairs, deal.hand).field!.map((t) => t.handScores[0]);
    // A fourth table's play stands in for the player's own.
    const mine = chairFieldResult(hearts.def, lineup, [BOTS.tactician!, BOTS.novice!], deal.hand);
    expect(resultOf(hearts, deal, deal.hand, field)).toBeNull();
    expect(mine.handScores[0]).toBeGreaterThanOrEqual(0);
    const s = standing(mine.handScores[0], field, true);
    expect(s.beaten + s.tied).toBeLessThanOrEqual(3);
  });

  it('is asked for through the other-table protocol, which still refuses a game with no other table and no chairs', () => {
    const dealt = dailyHandDeal(hearts, DAY).hand;
    const strategyIds = ['tactician', 'tactician', 'tactician', 'tactician'] as const;
    const reply = runReferenceRequest({ id: 1, defId: 'hearts', dealt, strategyIds, chairs: ['novice', 'tactician'] });
    expect(reply.ok && reply.reference.field?.length).toBe(2);
    expect(runReferenceRequest({ id: 2, defId: 'hearts', dealt, strategyIds }).ok).toBe(false);
    expect(runReferenceRequest({ id: 3, defId: 'hearts', dealt, strategyIds, chairs: ['nobody'] }).ok).toBe(false);
  });

  it('seats eight tables: two Beginners, three Standards and three Experts, against Experts', () => {
    expect(FIELD_CHAIRS).toHaveLength(8);
    expect(FIELD_CHAIRS.filter((c) => c === HOUSE)).toHaveLength(3);
    for (const c of [...FIELD_CHAIRS, HOUSE]) expect(BOTS[c]).toBeDefined();
  });
});
