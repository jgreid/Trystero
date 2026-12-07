// Romanian Whist and Contract Whist, the two Oh Hell cousins added by the
// canonical-rules review (2026-12-07).
//
// Romanian Whist: the 32-card pack, the 1-8-1 series (24 hands, 15 in the
// short game, "eights first" reversed), a turned trump and none on the
// eight-card hands, the hook, the duty to trump when void, 5 + bid / minus
// the difference scoring, card memory reading a discard as "no trumps", and
// whole matches by every bot.
// Contract Whist: the 7-1-7 series (13 hands, 7 in the short game), the
// turned trump, the "trumps in rotation" and "only exact bids score" house
// rules (scoring and the bots' bid payoff both follow the rule), and whole
// matches.

import { describe, expect, it } from 'vitest';
import type { Card, GameDef, HandState, HouseRules, MatchState, SeatIndex, Suit } from '../src/core/types.js';
import { applyMove, dealHand, makeMatch, matchHands, matchShape } from '../src/core/engine.js';
import { mulberry32 } from '../src/modules/prng.js';
import { buildDeck } from '../src/modules/deck.js';
import { computeTableMemory } from '../src/modules/memory.js';
import { romanianWhistPayoff } from '../src/modules/scoring.js';
import { contractWhist, romanianWhist } from '../src/games/index.js';
import { ROMANIAN_EIGHTS_FIRST, romanianHandSize } from '../src/games/romanianWhist.js';
import { CONTRACT_EXACT_ONLY, CONTRACT_TRUMP_ROTATION, contractHandSize } from '../src/games/contractWhist.js';
import { forecasterBot, randomBot, tacticianBot } from '../src/bots/index.js';
import { projectHandFor } from '../src/wire/view.js';
import { reconstructStateFromPlayerView } from '../src/wire/reconstruct.js';
import { playMatch } from '../src/sim/runner.js';
import { card, play, playingState, scoringState } from './fixtures.js';

const sizes = (def: typeof romanianWhist, match: MatchState, hands: number) =>
  Array.from({ length: hands }, (_, i) => def.handSize(i + 1, matchShape(def, match)));
const FOUR = [tacticianBot, tacticianBot, tacticianBot, tacticianBot];
const at = (def: typeof romanianWhist, handNumber: number, seed: number, opts?: Parameters<typeof makeMatch>[1]): HandState =>
  dealHand(def, { ...makeMatch(def, opts), handNumber: handNumber - 1, dealer: 1 as SeatIndex }, mulberry32(seed));

/** Seat 0 to play `hand` to a trick already holding `plays` (led by the first of them). */
const toPlay = (hand: Card[], plays: ReturnType<typeof play>[], trumpSuit: Suit | null): HandState =>
  playingState({ hand, plays, leadSuit: plays[0]?.card.suit ?? null, trumpSuit, currentPlayer: 0 as SeatIndex });

/** The hand scores of a hand where each seat bid `bids[s]` and took `took[s]` tricks. */
function scores(def: GameDef, bids: [number, number, number, number], took: [number, number, number, number], houseRules?: HouseRules): readonly number[] {
  const won = took.map((n, s) => Array.from({ length: 4 * n }, (_, i) => card('clubs', 2, `-${s}-${i}`)));
  const state = { ...scoringState([won[0]!, won[1]!, won[2]!, won[3]!], bids), ...(houseRules ? { houseRules } : {}) };
  return def.scoring(state).handScores;
}

describe('romanian whist: the pack and the series', () => {
  it('plays with 32 cards, ace down to seven', () => {
    const deck = buildDeck(romanianWhist.deck);
    expect(deck).toHaveLength(32);
    expect(Math.min(...deck.map((c) => c.rank))).toBe(7);
  });

  it('the full game is 24 hands: four of one card, up to four of eight, back to four of one', () => {
    expect(romanianWhist.defaultTargetScore).toBe(24);
    expect(sizes(romanianWhist, makeMatch(romanianWhist), 24)).toEqual([
      1, 1, 1, 1, 2, 3, 4, 5, 6, 7, 8, 8, 8, 8, 7, 6, 5, 4, 3, 2, 1, 1, 1, 1,
    ]);
    expect(romanianHandSize(60, 24)).toBe(1); // past the end: the last size, never 0
  });

  it('the short game is one hand of each size, up and back: 15 hands', () => {
    expect(sizes(romanianWhist, makeMatch(romanianWhist, { targetScore: 15 }), 15)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 7, 6, 5, 4, 3, 2, 1]);
    expect(romanianWhist.targetScorePresets).toEqual([15, 24]);
    expect(matchHands(romanianWhist, 100)).toBe(24); // a points target left over from another game
  });

  it('"eights first" puts the big hands at both ends', () => {
    const rules = { houseRules: { [ROMANIAN_EIGHTS_FIRST]: true } };
    expect(sizes(romanianWhist, makeMatch(romanianWhist, rules), 24)).toEqual([
      8, 8, 8, 8, 7, 6, 5, 4, 3, 2, 1, 1, 1, 1, 2, 3, 4, 5, 6, 7, 8, 8, 8, 8,
    ]);
    expect(sizes(romanianWhist, makeMatch(romanianWhist, { targetScore: 15, ...rules }), 15)).toEqual([8, 7, 6, 5, 4, 3, 2, 1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('every length says what it is', () => {
    const say = (targetScore: number, eights = false) =>
      romanianWhist.describeMatchLength!({ targetScore, houseRules: { [ROMANIAN_EIGHTS_FIRST]: eights } });
    expect(say(24)).toBe('24 hands: four of 1 card, up to four of 8, and back down to four of 1');
    expect(say(15)).toBe('15 hands: 1 card each, up to 8, and back down to 1');
    expect(say(24, true)).toContain('four of 8 cards, down to four of 1');
    expect(say(15, true)).toBe('15 hands: 8 cards each, down to 1, and back up to 8');
  });
});

describe('romanian whist: trump, bidding and play', () => {
  it('turns the next card for trump; an eight-card hand deals the pack out and has none', () => {
    const small = at(romanianWhist, 6, 3);
    expect(small.hands.map((h) => h.length)).toEqual([3, 3, 3, 3]);
    expect(small.trump.suit).toBe(small.trump.flippedCard!.suit);
    expect(small.hands.flat().some((c) => c.id === small.trump.flippedCard!.id)).toBe(false);
    const big = at(romanianWhist, 12, 3);
    expect(big.hands.map((h) => h.length)).toEqual([8, 8, 8, 8]);
    expect(big.trump.suit).toBeNull();
    expect(big.trump.flippedCard).toBeUndefined();
  });

  it('the dealer bids last and may not make the bids add up', () => {
    let s = at(romanianWhist, 6, 3); // three cards each
    const dealer = s.dealer;
    for (const k of [1, 2, 3]) s = applyMove(romanianWhist, s, { kind: 'bid', seat: ((dealer + k) % 4) as SeatIndex, bid: 1 });
    expect(() => applyMove(romanianWhist, s, { kind: 'bid', seat: dealer, bid: 0 })).toThrow();
    expect(applyMove(romanianWhist, s, { kind: 'bid', seat: dealer, bid: 1 }).phase.kind).toBe('playing');
  });

  it('a player who cannot follow must trump; with no trump either, anything goes', () => {
    const lead = [play(3, card('hearts', 10))];
    const ids = (hand: Card[]) => romanianWhist.legalMoves(toPlay(hand, lead, 'spades'), 0 as SeatIndex).map((c) => c.id).sort();
    const [h9, s7, sA, c8, dK] = [card('hearts', 9), card('spades', 7), card('spades', 14), card('clubs', 8), card('diamonds', 13)];
    expect(ids([h9, s7, c8])).toEqual([h9.id]); // can follow: must
    expect(ids([s7, sA, c8, dK])).toEqual([s7.id, sA.id].sort()); // void: must trump
    expect(ids([c8, dK])).toEqual([c8.id, dK.id].sort()); // neither: free
    expect(romanianWhist.legalMoves(toPlay([h9, s7, c8], [], 'spades'), 0 as SeatIndex)).toHaveLength(3); // on lead: anything
  });

  it('with no trump (eight-card hands) a void player may discard anything', () => {
    const s = toPlay([card('clubs', 8), card('spades', 14)], [play(3, card('hearts', 10))], null);
    expect(romanianWhist.legalMoves(s, 0 as SeatIndex)).toHaveLength(2);
  });

  it('card memory reads a plain discard as out of trumps too', () => {
    const s = toPlay(
      [card('hearts', 7)],
      [play(1, card('hearts', 10)), play(2, card('clubs', 8)), play(3, card('spades', 9))],
      'spades',
    );
    const mem = computeTableMemory(s, romanianWhist.ranking);
    expect(mem.voids[2]).toMatchObject({ hearts: true, spades: true });
    expect(mem.voids[3]).toMatchObject({ hearts: true, spades: false }); // trumped: may still hold trumps
    // Without the flag (every other game) the discard says nothing about trumps.
    expect(computeTableMemory(s).voids[2]!.spades).toBe(false);
  });
});

describe('romanian whist: scoring and whole matches', () => {
  it('an exact bid scores 5 plus the bid; a miss loses the difference', () => {
    expect(romanianWhistPayoff(3, 3)).toBe(8);
    expect(romanianWhistPayoff(0, 0)).toBe(5);
    expect(romanianWhistPayoff(2, 3)).toBe(-1);
    expect(romanianWhistPayoff(4, 3)).toBe(-1);
    expect(romanianWhistPayoff(0, 3)).toBe(-3);
    expect(romanianWhistPayoff(6, 3)).toBe(-3);
  });

  it('a hand is scored seat by seat from bids and tricks', () => {
    expect(scores(romanianWhist, [2, 0, 1, 1], [2, 1, 1, 0])).toEqual([7, -1, 6, -1]);
  });

  it('a match is 24 hands (15 short), the top total winning, for every bot', () => {
    for (const [bots, seed] of [[FOUR, 5], [[randomBot, randomBot, randomBot, randomBot], 6]] as const) {
      const r = playMatch(romanianWhist, [...bots], seed);
      expect(r.decided).toBe(true);
      expect(r.hands).toBe(24);
      const top = Math.max(...r.scores);
      expect(r.winners).toEqual(([0, 1, 2, 3] as SeatIndex[]).filter((x) => r.scores[x] === top));
    }
    expect(playMatch(romanianWhist, [forecasterBot, tacticianBot, tacticianBot, tacticianBot], 7, { targetScore: 15 }).hands).toBe(15);
  });

  it('a no-trump hand crosses the wire', () => {
    const big = at(romanianWhist, 12, 9);
    const rebuilt = reconstructStateFromPlayerView(projectHandFor(big, 2 as SeatIndex));
    expect(rebuilt.trump.suit).toBeNull();
    expect(rebuilt.hands[2]).toHaveLength(8);
    expect(rebuilt.phase.kind).toBe('bidding');
  });
});

describe('contract whist', () => {
  it('is thirteen hands, seven cards down to one and back; the short game stops at one', () => {
    expect(contractWhist.defaultTargetScore).toBe(13);
    expect(sizes(contractWhist, makeMatch(contractWhist), 13)).toEqual([7, 6, 5, 4, 3, 2, 1, 2, 3, 4, 5, 6, 7]);
    expect(sizes(contractWhist, makeMatch(contractWhist, { targetScore: 7 }), 7)).toEqual([7, 6, 5, 4, 3, 2, 1]);
    expect(contractHandSize(30, 13)).toBe(7);
    expect(contractHandSize(30, 7)).toBe(1);
    expect(contractWhist.describeMatchLength!({ targetScore: 7, houseRules: {} })).toBe('7 hands: 7 cards each, down to 1');
    expect(matchHands(contractWhist, 100)).toBe(13);
  });

  it('turns a card for trump by default', () => {
    const s = at(contractWhist, 1, 4);
    expect(s.hands.map((h) => h.length)).toEqual([7, 7, 7, 7]);
    expect(s.trump.flippedCard).toBeDefined();
    expect(s.trump.suit).toBe(s.trump.flippedCard!.suit);
  });

  it('"trumps in rotation": hearts, clubs, diamonds, spades, round again, with no card turned', () => {
    const rules = { houseRules: { [CONTRACT_TRUMP_ROTATION]: true } };
    const suits = [1, 2, 3, 4, 5, 13].map((n) => at(contractWhist, n, 4, rules).trump);
    expect(suits.map((t) => t.suit)).toEqual(['hearts', 'clubs', 'diamonds', 'spades', 'hearts', 'hearts']);
    expect(suits.every((t) => t.flippedCard === undefined)).toBe(true);
  });

  it('scores a point a trick plus 10 for the exact bid', () => {
    expect(scores(contractWhist, [2, 0, 1, 1], [2, 1, 1, 0])).toEqual([12, 1, 11, 0]);
  });

  it('"only exact bids score": 10 plus the bid, nothing for a miss, and the bots are told', () => {
    expect(scores(contractWhist, [2, 0, 1, 1], [2, 1, 1, 0], { [CONTRACT_EXACT_ONLY]: true })).toEqual([12, 0, 11, 0]);
    const payoff = contractWhist.bidding!.payoff;
    expect(payoff(3, 2)).toBe(3);
    expect(payoff(3, 2, { [CONTRACT_EXACT_ONLY]: true })).toBe(0);
    expect(payoff(0, 0, { [CONTRACT_EXACT_ONLY]: true })).toBe(10);
  });

  it('a match is thirteen hands under every rule set', () => {
    for (const houseRules of [{}, { [CONTRACT_TRUMP_ROTATION]: true, [CONTRACT_EXACT_ONLY]: true }]) {
      const r = playMatch(contractWhist, FOUR, 11, { houseRules });
      expect(r.match.houseRules).toMatchObject(houseRules);
      expect(r.decided).toBe(true);
      expect(r.hands).toBe(13);
    }
    expect(playMatch(contractWhist, [forecasterBot, tacticianBot, randomBot, tacticianBot], 12, { targetScore: 7 }).hands).toBe(7);
  });
});
