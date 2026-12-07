// Pitch (Setback) and the seams it needs: the one-round auction of suitless
// bids (2, 3, 4, Smudge) where the dealer may steal the bid and is stuck when
// all pass (a pass that is not legal, and the fallback move that copes), the
// pitch naming trump, follow-suit-or-trump, the four points (High, Low, Jack,
// Game) and the two house rules, the set-back scoring, the match rule that a
// side goes out only on a made bid (`FinalizeMatchResult.winners: null`), the
// table memory not reading a trump as a void, and the bots: the bidder, the
// Forecaster's bid by play-out, and whole bot-played matches.
import { describe, expect, it } from 'vitest';
import { applyMove, dealHand, finalizeHand, makeMatch } from '../src/core/engine.js';
import { fallbackMove } from '../src/core/botMove.js';
import type { Call, Card, CompletedTrick, HandState, MatchState, SeatIndex } from '../src/core/types.js';
import { pitch } from '../src/games/index.js';
import {
  DEALER_MUST_OUTBID,
  LOW_TO_HOLDER,
  PITCH_AUCTION,
  PITCH_RANKING,
  SMUDGE,
  gameValue,
  pitchFinalize,
  pitchHandScores,
  pitchPoints,
  pitcherScore,
} from '../src/modules/pitch.js';
import { protocolLegalCalls } from '../src/modules/auction.js';
import { computeTableMemory } from '../src/modules/memory.js';
import { mulberry32 } from '../src/modules/prng.js';
import { forecasterBot, randomBot, saboteurBot, specialistBot, tacticianBot } from '../src/bots/index.js';
import { bestPitch, pitchCall, pitchExpectation } from '../src/bots/pitchBot.js';
import { playMatch, playOut, standardRngPool } from '../src/sim/runner.js';
import { projectHandFor } from '../src/wire/view.js';

const T = tacticianBot;
const c = (suit: Card['suit'], rank: number): Card => ({ suit, rank, id: `${suit}-${rank}` });
const rules = (on: Readonly<Record<string, boolean>> = {}): MatchState => makeMatch(pitch, { houseRules: on });
const deal = (seed = 1, match: MatchState = rules()): HandState => dealHand(pitch, match, mulberry32(seed));
const pass: Call = { kind: 'pass' };
const bid = (level: 2 | 3 | 4 | 5): Call => ({ kind: 'bid', level, strain: 'notrump' });
const call = (s: HandState, k: Call): HandState => {
  if (s.phase.kind !== 'auction') throw new Error('not in the auction');
  return applyMove(pitch, s, { kind: 'call', seat: s.phase.toCall, call: k });
};
const calls = (s: HandState, ...ks: readonly Call[]): HandState => ks.reduce(call, s);
const legalNow = (s: HandState): readonly string[] => {
  if (s.phase.kind !== 'auction') throw new Error('not in the auction');
  const side = s.phase.toCall % 2 === 0 ? 0 : 1;
  return protocolLegalCalls(PITCH_AUCTION, s.phase, side, pitch.partnerships!, s.houseRules).map((k) =>
    k.kind === 'bid' ? PITCH_AUCTION.bidLabel!(k) : k.kind,
  );
};

/** A finished-looking hand: `tricks` as [leader, four cards in seat order from the leader, winner]. */
function played(
  trump: Card['suit'],
  tricks: readonly (readonly [SeatIndex, readonly [Card, Card, Card, Card], SeatIndex])[],
  declarer: SeatIndex,
  level: number,
  on: Readonly<Record<string, boolean>> = {},
): HandState {
  const completedTricks: CompletedTrick[] = tricks.map(([leader, cards, winner]) => ({
    plays: cards.map((card, i) => ({ seat: ((leader + i) % 4) as SeatIndex, card })),
    leadSuit: cards[0].suit,
    trumpSuit: trump,
    winner,
  }));
  return {
    ...deal(1, rules(on)),
    trump: { suit: trump, ineligible: null },
    completedTricks,
    contract: { level: level as 2, strain: 'notrump', doubling: 'none', declarer, dummy: ((declarer + 2) % 4) as SeatIndex, noDummy: true },
  };
}

describe('the deal and the auction', () => {
  it('deals six each from a full pack and opens the bidding on the dealer’s left', () => {
    const s = deal();
    expect(s.hands.map((h) => h.length)).toEqual([6, 6, 6, 6]);
    expect(s.phase.kind === 'auction' && s.phase.toCall).toBe((s.dealer + 1) % 4);
    expect(legalNow(s)).toEqual(['pass', '2', '3', '4', 'Smudge']);
  });

  it('each bid must be higher than the last', () => {
    const s = call(deal(), bid(3));
    expect(legalNow(s)).toEqual(['pass', '4', 'Smudge']);
    expect(() => call(s, bid(2))).toThrow();
    expect(() => call(s, bid(3))).toThrow();
  });

  it('the dealer may steal the bid by matching it, and then pitches', () => {
    const s = calls(deal(), bid(2), pass, bid(3));
    expect(legalNow(s)).toEqual(['pass', '3', '4', 'Smudge']);
    const done = call(s, bid(3));
    expect(done.phase.kind).toBe('playing');
    expect(done.contract).toMatchObject({ level: 3, declarer: done.dealer, noDummy: true });
    expect(done.phase.kind === 'playing' && done.phase.currentPlayer).toBe(done.dealer);
  });

  it('house rule: the dealer must outbid', () => {
    const s = calls(deal(1, rules({ [DEALER_MUST_OUTBID]: true })), bid(2), pass, bid(3));
    expect(legalNow(s)).toEqual(['pass', '4', 'Smudge']);
  });

  it('a stuck dealer cannot pass, and the fallback move bids 2 for them', () => {
    const s = calls(deal(), pass, pass, pass);
    expect(legalNow(s)).toEqual(['2', '3', '4', 'Smudge']);
    expect(() => call(s, pass)).toThrow();
    expect(fallbackMove(pitch, s, s.dealer)).toEqual({ kind: 'call', seat: s.dealer, call: bid(2) });
    const done = call(s, bid(2));
    expect(done.contract).toMatchObject({ level: 2, declarer: done.dealer });
  });

  it('one round only: four calls and the auction is over', () => {
    const done = calls(deal(), bid(2), bid(3), pass, pass);
    expect(done.phase.kind).toBe('playing');
    expect(done.contract?.declarer).toBe((done.dealer + 2) % 4);
  });
});

describe('the play', () => {
  const start = (): HandState => calls(deal(4), bid(2), pass, pass, pass);

  it('the pitcher leads any card, and its suit becomes trump', () => {
    const s = start();
    const pitcher = s.contract!.declarer;
    expect(s.trump.suit).toBeNull();
    expect(pitch.legalMoves(s, pitcher)).toHaveLength(6);
    const led = s.hands[pitcher][0]!;
    const next = applyMove(pitch, s, { kind: 'play', seat: pitcher, card: led });
    expect(next.trump.suit).toBe(led.suit);
  });

  it('follow suit or trump: holding the suit led, a trump is still legal; a side suit is not', () => {
    const base = start();
    const hand = [c('clubs', 5), c('clubs', 9), c('hearts', 3), c('diamonds', 14), c('spades', 2), c('spades', 7)];
    const s: HandState = {
      ...base,
      trump: { suit: 'hearts', ineligible: null },
      hands: [hand, base.hands[1], base.hands[2], base.hands[3]],
      phase: { kind: 'playing', currentPlayer: 0, tricksPlayed: 1, trick: { plays: [{ seat: 3, card: c('clubs', 12) }], leadSuit: 'clubs' } },
    };
    expect(pitch.legalMoves(s, 0).map((x) => x.id)).toEqual(['clubs-5', 'clubs-9', 'hearts-3']);
    const voidInClubs: HandState = { ...s, hands: [hand.slice(2), s.hands[1], s.hands[2], s.hands[3]] };
    expect(pitch.legalMoves(voidInClubs, 0)).toHaveLength(4);
    const trumpLed: HandState = { ...s, phase: { ...s.phase, trick: { plays: [{ seat: 3, card: c('hearts', 12) }], leadSuit: 'hearts' } } as HandState['phase'] };
    expect(pitch.legalMoves(trumpLed, 0).map((x) => x.id)).toEqual(['hearts-3']);
  });

  it('a trump on a side-suit lead is not read as a void', () => {
    const s = played('hearts', [[0, [c('clubs', 12), c('hearts', 4), c('clubs', 3), c('diamonds', 9)], 1]], 0, 2);
    const mem = computeTableMemory(s, PITCH_RANKING);
    expect(mem.voids[1]!.clubs).toBe(false);
    expect(mem.voids[3]!.clubs).toBe(true);
  });
});

describe('the four points', () => {
  // Hearts trump. Side 0 (seats 0 and 2) wins tricks 1 and 3; side 1 wins trick 2.
  const hand = (on: Readonly<Record<string, boolean>> = {}, level = 2) =>
    played(
      'hearts',
      [
        [0, [c('hearts', 14), c('hearts', 3), c('hearts', 11), c('hearts', 9)], 0],
        [0, [c('clubs', 10), c('clubs', 14), c('clubs', 2), c('clubs', 4)], 1],
        [1, [c('spades', 5), c('spades', 13), c('spades', 6), c('spades', 7)], 2],
      ],
      0,
      level,
      on,
    );

  it('cards count toward Game: ace 4, king 3, queen 2, jack 1, ten 10', () => {
    expect([14, 13, 12, 11, 10, 9, 2].map((r) => gameValue(c('clubs', r)))).toEqual([4, 3, 2, 1, 10, 0, 0]);
  });

  it('High to the side dealt it, Low and Jack to the side that wins them, Game to the bigger count', () => {
    const won = pitchPoints(hand());
    expect(won.high).toBe(0); // A♥, played by seat 0
    expect(won.low).toBe(0); // 3♥, played by seat 1, won by seat 0
    expect(won.jack).toBe(0);
    expect(won.gameCount).toEqual([4 + 1 + 3, 10 + 4]);
    expect(won.game).toBe(1);
    expect(won.points).toEqual([3, 1]);
  });

  it('house rule: Low goes to the side that was dealt it', () => {
    const won = pitchPoints(hand({ [LOW_TO_HOLDER]: true }));
    expect(won.low).toBe(1);
    expect(won.points).toEqual([2, 2]);
  });

  it('no jack of trumps in play: nobody scores Jack; a tied Game goes to nobody', () => {
    const s = played(
      'hearts',
      [
        [0, [c('hearts', 14), c('hearts', 3), c('clubs', 13), c('hearts', 9)], 0],
        [0, [c('clubs', 5), c('clubs', 14), c('diamonds', 13), c('clubs', 4)], 1],
      ],
      0,
      2,
    );
    const won = pitchPoints(s);
    expect(won.jack).toBeNull();
    expect(won.gameCount).toEqual([7, 7]);
    expect(won.game).toBeNull();
    expect(won.points).toEqual([2, 0]);
  });

  it('the pitchers score their points when they cover the bid, and the other side always scores its own', () => {
    expect(pitchHandScores(hand({}, 3))).toMatchObject({ scores: [3, 1], made: true });
    expect(pitchHandScores(hand({}, 2))).toMatchObject({ scores: [3, 1], made: true });
  });

  it('a bid not covered is set back by the bid', () => {
    expect(pitchHandScores(hand({}, 4))).toMatchObject({ scores: [-4, 1], made: false });
    const scored = pitch.scoring({ ...hand({}, 4), phase: { kind: 'scoring', result: { handScores: [0, 0, 0, 0], raw: [0, 0, 0, 0], floored: [false, false, false, false], breakdown: [{}, {}, {}, {}] } } });
    expect(scored.handScores).toEqual([-4, 1, -4, 1]);
    expect(scored.breakdown[0]).toMatchObject({ makers: true, made: false, high: true, low: true, jack: true, game: false, level: 4 });
  });

  it('Smudge needs all six tricks, all four points and the jack: 5 or set back 5', () => {
    expect(pitcherScore(SMUDGE, 4, 6, true)).toBe(5);
    expect(pitcherScore(SMUDGE, 4, 5, true)).toBe(-5);
    expect(pitcherScore(SMUDGE, 3, 6, false)).toBe(-5);
    expect(pitcherScore(4, 4, 6, true)).toBe(4); // a sweep on a bid of 4 is still 4
  });

  it('bot-played hands hand out at most four points, and High and Low every time', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const end = playOut(pitch, [T, T, T, T], deal(seed), standardRngPool(seed));
      const won = pitchPoints(end);
      expect(won.high).not.toBeNull();
      expect(won.low).not.toBeNull();
      expect(won.points[0] + won.points[1]).toBeGreaterThanOrEqual(2);
      expect(won.points[0] + won.points[1]).toBeLessThanOrEqual(4);
      expect(end.completedTricks).toHaveLength(6);
    }
  });
});

describe('the match', () => {
  const scoredHand = (declarer: SeatIndex, handScores: readonly [number, number, number, number]): HandState => ({
    ...deal(),
    contract: { level: 2, strain: 'notrump', doubling: 'none', declarer, dummy: ((declarer + 2) % 4) as SeatIndex, noDummy: true },
    phase: { kind: 'scoring', result: { handScores, raw: handScores, floored: [false, false, false, false], breakdown: [{}, {}, {}, {}] } },
  });
  const at = (scores: readonly [number, number, number, number]): MatchState => ({ ...rules(), cumulativeScores: scores });

  it('a side that makes its bid and reaches 21 goes out', () => {
    const m = finalizeHand(pitch, scoredHand(0, [3, 1, 3, 1]), at([18, 10, 18, 10]));
    expect(m.winners).toEqual([0, 2]);
  });

  it('a side that reaches 21 on the other side’s pitch has to wait', () => {
    const m = finalizeHand(pitch, scoredHand(0, [2, 2, 2, 2]), at([10, 19, 10, 19]));
    expect(m.cumulativeScores).toEqual([12, 21, 12, 21]);
    expect(m.winners).toBeNull();
  });

  it('pagat’s example: at 18 a made bid of 3 wins, though the other side has 25', () => {
    const m = finalizeHand(pitch, scoredHand(2, [3, 1, 3, 1]), at([18, 24, 18, 24]));
    expect(m.cumulativeScores).toEqual([21, 25, 21, 25]);
    expect(m.winners).toEqual([0, 2]);
  });

  it('a side past 21 that is set back does not go out', () => {
    const m = finalizeHand(pitch, scoredHand(0, [-2, 3, -2, 3]), at([23, 5, 23, 5]));
    expect(m.winners).toBeNull();
    expect(pitchFinalize({ aux: undefined, hand: scoredHand(0, [-2, 3, -2, 3]), handScores: [-2, 3, -2, 3], cumulative: [21, 8, 21, 8], targetScore: 21 }).winners).toBeNull();
  });

  it('bot matches finish with a partnership as the winner, at every level of bot', () => {
    for (const [i, bot] of [T, randomBot, saboteurBot, specialistBot].entries()) {
      const out = playMatch(pitch, [bot, T, bot, T], 40 + i);
      expect(out.match.winners === null ? [] : [...out.match.winners].sort()).toSatisfy(
        (w: number[]) => w.join() === '0,2' || w.join() === '1,3',
      );
      const top = out.match.winners![0]!;
      expect(out.match.cumulativeScores[top]).toBeGreaterThanOrEqual(21);
    }
  });
});

describe('the bots', () => {
  it('the estimate likes the top trumps and the jack', () => {
    const strong = [c('hearts', 14), c('hearts', 13), c('hearts', 11), c('hearts', 2), c('clubs', 14), c('spades', 10)];
    const weak = [c('hearts', 9), c('hearts', 6), c('clubs', 8), c('clubs', 5), c('spades', 7), c('diamonds', 4)];
    expect(bestPitch(strong).suit).toBe('hearts');
    expect(pitchExpectation(strong, 'hearts')).toBeGreaterThan(2.7);
    expect(bestPitch(weak).expected).toBeLessThan(1.4);
  });

  it('bids on a strong hand, passes a weak one, and bids 2 when stuck', () => {
    const base = deal(2);
    const first = base.phase.kind === 'auction' ? base.phase.toCall : 0;
    const give = (s: HandState, seat: SeatIndex, hand: readonly Card[]): HandState => ({
      ...s,
      hands: s.hands.map((h, i) => (i === seat ? hand : h)) as unknown as HandState['hands'],
    });
    const strong = [c('hearts', 14), c('hearts', 13), c('hearts', 11), c('hearts', 2), c('clubs', 14), c('spades', 10)];
    const weak = [c('hearts', 9), c('hearts', 6), c('clubs', 8), c('clubs', 5), c('spades', 7), c('diamonds', 4)];
    const ctx = (s: HandState, seat: SeatIndex) => ({ state: s, def: pitch, seat, rng: mulberry32(1) });
    expect(pitchCall(ctx(give(base, first, strong), first))).toEqual(bid(2));
    expect(pitchCall(ctx(give(base, first, weak), first))).toEqual(pass);
    const stuck = give(calls(base, pass, pass, pass), base.dealer, weak);
    expect(pitchCall(ctx(stuck, base.dealer))).toEqual(bid(2));
  });

  it('the Forecaster makes legal calls and plays, searching its bid', () => {
    const end = playOut(pitch, [forecasterBot, T, forecasterBot, T], deal(9), standardRngPool(9));
    expect(end.phase.kind).toBe('scoring');
    expect(end.completedTricks).toHaveLength(6);
  });
});

describe('on the wire', () => {
  it('the house rules ride on the hand, so a remote picker offers the same calls', () => {
    const s = calls(deal(1, rules({ [DEALER_MUST_OUTBID]: true })), bid(2), pass, pass);
    const view = projectHandFor(s, s.dealer);
    expect(view.houseRules).toEqual({ [LOW_TO_HOLDER]: false, [DEALER_MUST_OUTBID]: true });
  });
});
