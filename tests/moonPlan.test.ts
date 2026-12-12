// The planned moon (bots/moon.ts `shooterCard` / `shooterPass`, and the
// Forecaster's use of them): a seat going for every point cashes its sure
// tricks, side suits first, wins what it can, and drops the attempt the
// moment a point goes elsewhere; an expert holding the high cards keeps them
// in the pass and takes the lot; the bar it has to clear moves with the
// seat's nerve (`moonThreshold`, `withTemperament`). The defence it meets:
// a defender's discards keep a card in every suit (tests/moon.test.ts). Also the search reward
// that makes a moon worth planning: Hearts values a hand against the table.
import { describe, expect, it } from 'vitest';
import { forecasterBot, tacticianBot } from '../src/bots/index.js';
import { MOON_PLAN_Z, moonOpenFor, moonThreshold, shooterCard, shooterPass } from '../src/bots/moon.js';
import { terminalReward } from '../src/bots/reward.js';
import { withTemperament, type BotContext } from '../src/bots/types.js';
import { dealHand, makeMatch } from '../src/core/engine.js';
import type { Card, HandState, SeatIndex } from '../src/core/types.js';
import { hearts } from '../src/games/index.js';
import { mulberry32 } from '../src/modules/prng.js';
import { playOut, standardRngPool } from '../src/sim/runner.js';
import { card, play, playingState, scoringState } from './fixtures.js';

const points = (c: Card): number => (c.suit === 'hearts' ? 1 : c.suit === 'spades' && c.rank === 12 ? 13 : 0);
const SUITS = ['spades', 'hearts', 'diamonds', 'clubs'] as const;

function spot(hand: Card[], plays: ReturnType<typeof play>[], won: Partial<Record<SeatIndex, Card[]>> = {}): HandState {
  const s = playingState({
    hand,
    oppHandSizes: [0, hand.length, hand.length, hand.length],
    leadSuit: plays[0]?.card.suit ?? null,
    plays,
    completedTricks: 4,
    heartsBroken: true,
  });
  return { ...s, wonCards: [won[0] ?? [], won[1] ?? [], won[2] ?? [], won[3] ?? []] };
}
const shoot = (s: HandState): Card | null => shooterCard(s, 0, s.hands[0], points);

/** A hand of Hearts with seat 0 holding `mine` and the rest of the pack dealt round the table. */
function dealt(mine: Card[], phase: 'passing' | 'playing'): HandState {
  // Hand 4 is the hold hand (no pass); hand 1 passes left.
  const base = dealHand(hearts, { ...makeMatch(hearts, {}), handNumber: phase === 'playing' ? 3 : 0 }, mulberry32(7));
  const taken = new Set(mine.map((c) => c.id));
  const rest: Card[] = [];
  for (const suit of SUITS) for (let rank = 2; rank <= 14; rank++) if (!taken.has(`${suit}-${rank}`)) rest.push(card(suit, rank));
  const hands = [mine, rest.filter((_, i) => i % 3 === 0), rest.filter((_, i) => i % 3 === 1), rest.filter((_, i) => i % 3 === 2)];
  const leader = hands.findIndex((h) => h.some((c) => c.id === 'clubs-2')) as SeatIndex;
  return {
    ...base,
    hands: hands as unknown as HandState['hands'],
    phase: base.phase.kind === 'playing' ? { ...base.phase, currentPlayer: leader } : base.phase,
  };
}

describe('the shooter', () => {
  it('cashes the sure tricks of its longest side suit before the hearts', () => {
    const hand = [card('hearts', 14), card('hearts', 13), card('clubs', 14), card('diamonds', 14), card('diamonds', 13), card('diamonds', 5)];
    expect(shoot(spot(hand, []))?.id).toBe('diamonds-14');
  });

  it('wins a trick it can, the cheapest way when it plays last', () => {
    const hand = [card('hearts', 14), card('hearts', 12), card('hearts', 3)];
    const led = [play(1, card('hearts', 10)), play(2, card('hearts', 5)), play(3, card('hearts', 6))];
    expect(shoot(spot(hand, led))?.id).toBe('hearts-12');
    expect(shoot(spot(hand, led.slice(0, 2)))?.id).toBe('hearts-14');
  });

  it('gives up when a point is going elsewhere, or has gone', () => {
    const hand = [card('hearts', 9), card('clubs', 3), card('clubs', 2)];
    expect(shoot(spot(hand, [play(1, card('hearts', 10))]))).toBeNull();
    const lost = spot(hand, [], { 2: [card('hearts', 4)] });
    expect(moonOpenFor(lost, 0, points)).toBe(false);
    expect(shoot(lost)).toBeNull();
  });

  it('ducks a trick with nothing on it without spending a point', () => {
    const hand = [card('hearts', 9), card('clubs', 3), card('diamonds', 2)];
    expect(shoot(spot(hand, [play(1, card('spades', 10))]))?.id).toBe('diamonds-2');
  });

  it('passes its lowest cards, low hearts first, and never the queen', () => {
    const hand = [card('spades', 12), card('hearts', 2), card('clubs', 2), card('clubs', 3), card('hearts', 14), card('diamonds', 13)];
    expect(shooterPass(hand, 3, points).map((c) => c.id)).toEqual(['hearts-2', 'clubs-2', 'clubs-3']);
  });
});

describe('nerve', () => {
  it('lowers the bar for a bold seat and raises it for a cautious one', () => {
    expect(moonThreshold()).toBe(MOON_PLAN_Z);
    expect(moonThreshold(1)).toBeLessThan(moonThreshold(0));
    expect(moonThreshold(-1)).toBeGreaterThan(moonThreshold(0));
    expect(moonThreshold(5)).toBe(moonThreshold(1));
    expect(moonThreshold(-Infinity)).toBe(Infinity);
  });

  it('reaches the bot through withTemperament, and a temperament already set stands', () => {
    const seen: (number | undefined)[] = [];
    const probe = { ...tacticianBot, chooseCard: (ctx: BotContext) => (seen.push(ctx.temperament?.nerve), tacticianBot.chooseCard(ctx)) };
    const s = spot([card('clubs', 3), card('clubs', 2)], []);
    const ctx = { state: s, def: hearts, seat: 0 as SeatIndex, rng: mulberry32(1) };
    withTemperament(probe, { nerve: 1 }).chooseCard(ctx);
    withTemperament(probe, { nerve: 1 }).chooseCard({ ...ctx, temperament: { nerve: -1 } });
    expect(seen).toEqual([1, -1]);
    expect(withTemperament(probe, { nerve: 1 }).id).toBe(probe.id);
  });
});

describe('the Forecaster plans a moon', () => {
  // The top spades and eight hearts from the ace down: the ordinary pass would give the spades away.
  const strong = [
    card('spades', 14), card('spades', 13), card('spades', 12),
    card('hearts', 14), card('hearts', 13), card('hearts', 12), card('hearts', 11), card('hearts', 10), card('hearts', 9), card('hearts', 8), card('hearts', 7),
    card('clubs', 4), card('clubs', 3),
  ];
  const low = ['clubs-3', 'clubs-4', 'hearts-7'];

  it('keeps its high cards in the pass', () => {
    const state = dealt(strong, 'passing');
    expect(tacticianBot.choosePass!({ state, def: hearts, seat: 0, rng: mulberry32(1) }).map((c) => c.id)).toContain('spades-14');
    for (const seed of [1, 2, 3]) {
      const pass = forecasterBot.choosePass!({ state, def: hearts, seat: 0, rng: mulberry32(seed) });
      expect(pass.map((c) => c.id).sort()).toEqual(low);
    }
  });

  it('never does with the plan switched off', () => {
    const state = dealt(strong, 'passing');
    const off = withTemperament(forecasterBot, { nerve: -Infinity });
    const pass = off.choosePass!({ state, def: hearts, seat: 0, rng: mulberry32(1) });
    expect(pass.map((c) => c.id).sort()).not.toEqual(low);
  });

  it('and takes every point when the hand is played', () => {
    const winners = [...strong.slice(0, 10), card('diamonds', 14), card('diamonds', 13), card('clubs', 14)];
    const state = dealt(winners, 'playing');
    const final = playOut(hearts, [forecasterBot, tacticianBot, tacticianBot, tacticianBot], state, standardRngPool(3));
    expect(final.phase.kind === 'scoring' && final.phase.result.shotTheMoon).toBe(0);
  });
});

describe('the Hearts search reward', () => {
  /** A scored hand with these points a seat. */
  const scored = (...handScores: number[]): HandState => {
    const s = scoringState([[], [], [], []]);
    if (s.phase.kind !== 'scoring') throw new Error('unreachable');
    return { ...s, phase: { ...s.phase, result: { ...s.phase.result, handScores: handScores as unknown as typeof s.phase.result.handScores } } };
  };

  it('ranks ordinary hands as the seat\'s own points do', () => {
    const few = scored(1, 12, 13, 0);
    const many = scored(6, 7, 13, 0);
    expect(terminalReward(hearts, few, 0)).toBeGreaterThan(terminalReward(hearts, many, 0));
  });

  it('puts a moon made above a clean hand, and a moon suffered below an ordinary bad hand', () => {
    const clean = scored(0, 13, 13, 0);
    const made = scored(0, 26, 26, 26);
    const suffered = scored(26, 0, 26, 26);
    const tookQueen = scored(10, 3, 13, 0);
    expect(terminalReward(hearts, made, 0)).toBeGreaterThan(terminalReward(hearts, clean, 0));
    expect(terminalReward(hearts, suffered, 0)).toBeLessThan(terminalReward(hearts, tookQueen, 0));
    for (const s of [clean, made, suffered, tookQueen]) {
      expect(terminalReward(hearts, s, 0)).toBeGreaterThanOrEqual(0);
      expect(terminalReward(hearts, s, 0)).toBeLessThanOrEqual(26);
    }
  });
});
