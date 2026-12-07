// Oh Hell and Wizard as series of hands of changing size (canonical-rules
// review, 2026-12-07): the hand-size series each match length names, the
// "seven cards every hand" house rule, a match that ends after its last hand
// with the top total winning, Oh Hell's standard scoring, Wizard's trump (a
// Jester or an empty stock: none; a Wizard: the dealer names it, then the
// bidding starts), and the guard that keeps an old points target from
// turning into a hundred-hand match.

import { describe, expect, it } from 'vitest';
import type { HandState, MatchState, SeatIndex } from '../src/core/types.js';
import { applyMove, dealHand, makeMatch, matchHands, matchShape } from '../src/core/engine.js';
import { chooseMoveForPhase } from '../src/core/botMove.js';
import { mulberry32 } from '../src/modules/prng.js';
import { ohHell, wizard } from '../src/games/index.js';
import { SEVEN_EVERY_HAND, seriesHandSize, seriesPeak } from '../src/games/ohHell.js';
import { WIZARD_FULL_ROUNDS, WIZARD_SEVEN_EVERY_HAND } from '../src/games/wizard.js';
import { ohHellPayoff } from '../src/modules/scoring.js';
import { legalTrumpCalls } from '../src/modules/trumpSelection.js';
import { randomBot, tacticianBot } from '../src/bots/index.js';
import { projectHandFor } from '../src/wire/view.js';
import { reconstructStateFromPlayerView } from '../src/wire/reconstruct.js';
import { playMatchResult } from './fixtures.js';

const sizes = (def: typeof ohHell, match: MatchState, hands: number) =>
  Array.from({ length: hands }, (_, i) => def.handSize(i + 1, matchShape(def, match)));
const FOUR = [tacticianBot, tacticianBot, tacticianBot, tacticianBot];

describe('oh hell: the series', () => {
  it('the full game is ten cards down to one and back up: 19 hands', () => {
    expect(ohHell.defaultTargetScore).toBe(19);
    expect(sizes(ohHell, makeMatch(ohHell), 19)).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('13 hands is seven down and up; 10 hands is ten down to one', () => {
    expect(sizes(ohHell, makeMatch(ohHell, { targetScore: 13 }), 13)).toEqual([7, 6, 5, 4, 3, 2, 1, 2, 3, 4, 5, 6, 7]);
    expect(sizes(ohHell, makeMatch(ohHell, { targetScore: 10 }), 10)).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
    expect(seriesPeak(19)).toBe(10);
    expect(seriesPeak(10)).toBe(10);
    expect(seriesHandSize(40, 19)).toBe(10); // past the end: the last size, never 0
  });

  it('every preset says what it is, and the default is one of them', () => {
    expect(ohHell.targetScorePresets).toContain(ohHell.defaultTargetScore);
    const say = (targetScore: number, seven = false) =>
      ohHell.describeMatchLength!({ targetScore, houseRules: { [SEVEN_EVERY_HAND]: seven } });
    expect(say(19)).toBe('19 hands: 10 cards each, down to 1, and back up to 10');
    expect(say(10)).toBe('10 hands: 10 cards each, down to 1');
    expect(say(13, true)).toBe('13 hands of seven cards');
  });

  it('"seven cards every hand" deals seven throughout', () => {
    const match = makeMatch(ohHell, { targetScore: 10, houseRules: { [SEVEN_EVERY_HAND]: true } });
    expect(sizes(ohHell, match, 10)).toEqual(Array(10).fill(7));
    expect(dealHand(ohHell, match, mulberry32(3)).hands.map((h) => h.length)).toEqual([7, 7, 7, 7]);
  });

  it('deals the size the series says and turns a trump from the stock', () => {
    const first = dealHand(ohHell, makeMatch(ohHell), mulberry32(2));
    expect(first.hands.map((h) => h.length)).toEqual([10, 10, 10, 10]);
    expect(first.trump.flippedCard).toBeDefined();
    expect(first.hands.flat().some((c) => c.id === first.trump.flippedCard!.id)).toBe(false);
    const tenth = dealHand(ohHell, { ...makeMatch(ohHell), handNumber: 9, dealer: 0 as SeatIndex }, mulberry32(2));
    expect(tenth.hands.map((h) => h.length)).toEqual([1, 1, 1, 1]);
  });

  it('a match ends after its last hand, the top total winning', () => {
    const r = playMatchResult(ohHell, FOUR, 5);
    expect(r.decided).toBe(true);
    expect(r.hands).toBe(19);
    const top = Math.max(...r.scores);
    expect(r.winners).toEqual(([0, 1, 2, 3] as SeatIndex[]).filter((s) => r.scores[s] === top));
  });

  it('scores a point a trick plus 10 for the exact bid', () => {
    expect(ohHellPayoff(3, 3)).toBe(13);
    expect(ohHellPayoff(0, 0)).toBe(10);
    expect(ohHellPayoff(2, 3)).toBe(2);
    expect(ohHellPayoff(4, 3)).toBe(4);
  });
});

describe('wizard: the series', () => {
  it('the full game is fifteen rounds of 1 to 15 cards; the short game every other round', () => {
    expect(wizard.defaultTargetScore).toBe(WIZARD_FULL_ROUNDS);
    expect(sizes(wizard, makeMatch(wizard), 15)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
    expect(sizes(wizard, makeMatch(wizard, { targetScore: 8 }), 8)).toEqual([1, 3, 5, 7, 9, 11, 13, 15]);
    expect(wizard.describeMatchLength!({ targetScore: 8, houseRules: {} })).toBe('8 rounds: 1 card each, then 3, 5, up to 15');
  });

  it('"seven cards every hand" deals seven throughout', () => {
    const match = makeMatch(wizard, { targetScore: 8, houseRules: { [WIZARD_SEVEN_EVERY_HAND]: true } });
    expect(sizes(wizard, match, 8)).toEqual(Array(8).fill(7));
  });

  it('the last round deals the whole pack and has no trump', () => {
    const last = dealHand(wizard, { ...makeMatch(wizard), handNumber: 14, dealer: 1 as SeatIndex }, mulberry32(4));
    expect(last.hands.map((h) => h.length)).toEqual([15, 15, 15, 15]);
    expect(last.trump.suit).toBeNull();
    expect(last.trump.flippedCard).toBeUndefined();
    expect(last.phase.kind).toBe('bidding');
  });

  it('a match is fifteen rounds, the top total winning', () => {
    const r = playMatchResult(wizard, FOUR, 8);
    expect(r.decided).toBe(true);
    expect(r.hands).toBe(15);
    const top = Math.max(...r.scores);
    expect(r.winners).toEqual(([0, 1, 2, 3] as SeatIndex[]).filter((s) => r.scores[s] === top));
  });
});

describe('wizard: the turned card', () => {
  /** The first deal (over seeds and rounds) whose turned card is of `suit`. */
  function dealWithTurned(suit: 'wizard' | 'jester'): HandState {
    for (let seed = 1; seed < 400; seed++) {
      for (const handNumber of [2, 5, 8]) {
        const s = dealHand(wizard, { ...makeMatch(wizard), handNumber, dealer: 2 as SeatIndex }, mulberry32(seed));
        if (s.trump.flippedCard?.suit === suit) return s;
      }
    }
    throw new Error(`no deal turned a ${suit}`);
  }

  it('a Jester turned: no trump, straight to the bidding', () => {
    const s = dealWithTurned('jester');
    expect(s.trump.suit).toBeNull();
    expect(s.phase.kind).toBe('bidding');
  });

  it('a Wizard turned: the dealer, and only the dealer, names any suit; then the bidding starts left of the dealer', () => {
    const s = dealWithTurned('wizard');
    expect(s.trump.suit).toBeNull();
    if (s.phase.kind !== 'trumpSelection') throw new Error(`expected trumpSelection, got ${s.phase.kind}`);
    expect(s.phase.toAct).toBe(s.dealer);
    expect(legalTrumpCalls(s, s.dealer).map((c) => (c.kind === 'name' ? c.suit : c.kind)).sort()).toEqual(['clubs', 'diamonds', 'hearts', 'spades']);
    const other = ((s.dealer + 1) % 4) as SeatIndex;
    expect(() => applyMove(wizard, s, { kind: 'trumpCall', seat: other, call: { kind: 'name', suit: 'hearts' } })).toThrow();
    const named = applyMove(wizard, s, { kind: 'trumpCall', seat: s.dealer, call: { kind: 'name', suit: 'hearts' } });
    expect(named.trump.suit).toBe('hearts');
    expect(named.trump.flippedCard?.suit).toBe('wizard');
    if (named.phase.kind !== 'bidding') throw new Error(`expected bidding, got ${named.phase.kind}`);
    expect(named.phase.bidder).toBe(other);
    expect(named.bids).toEqual([null, null, null, null]);
  });

  it('every bot names a suit as dealer, and the hand plays out', () => {
    const s = dealWithTurned('wizard');
    for (const bot of [randomBot, tacticianBot]) {
      let state = s;
      for (let guard = 0; state.phase.kind !== 'scoring' && guard < 400; guard++) {
        const seat =
          state.phase.kind === 'trumpSelection' ? state.phase.toAct : state.phase.kind === 'bidding' ? state.phase.bidder : state.phase.kind === 'playing' ? state.phase.currentPlayer : (0 as SeatIndex);
        const move = chooseMoveForPhase(bot, { state, def: wizard, seat, rng: mulberry32(seat + 1) });
        state = applyMove(wizard, state, move!);
      }
      expect(state.phase.kind).toBe('scoring');
      expect(state.trump.suit).not.toBeNull();
    }
  });

  it('the dealer’s choice crosses the wire: a seat’s view rebuilds the naming phase', () => {
    const s = dealWithTurned('wizard');
    const view = projectHandFor(s, s.dealer);
    const rebuilt = reconstructStateFromPlayerView(view);
    expect(rebuilt.phase.kind).toBe('trumpSelection');
    expect(legalTrumpCalls(rebuilt, s.dealer)).toHaveLength(4);
  });
});

describe('a match that counts hands ignores a points target left over from before', () => {
  it('falls back to the default length; its own presets stand', () => {
    expect(matchHands(ohHell, 100)).toBe(19);
    expect(matchHands(ohHell, 13)).toBe(13);
    expect(matchHands(wizard, 200)).toBe(15);
    expect(matchHands(wizard, 0)).toBe(15);
    const stale = makeMatch(ohHell, { targetScore: 100 });
    expect(sizes(ohHell, stale, 3)).toEqual([10, 9, 8]);
  });
});
