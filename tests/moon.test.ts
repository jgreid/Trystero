// The moon, as the heuristic bots see it (bots/moon.ts): a Tactician stops
// feeding a seat that holds every point so far (Hearts; Black Maria only with
// its house rule on), takes a cheap trick to end the attempt, keeps its
// stoppers, and goes on with a moon of its own once half the points are
// its. The Forecaster does not search past the card that stops a shooter.
// Last, a table of Tacticians against a seat that simply takes every trick
// it can: on main that seat shot the moon in most of the hands it tried.
import { describe, expect, it } from 'vitest';
import type { BotStrategy } from '../src/bots/types.js';
import { forecasterBot, tacticianBot } from '../src/bots/index.js';
import { MOON_DEFEND_AT, moonCard, soleHolder } from '../src/bots/moon.js';
import { tacticianStandingCard } from '../src/bots/tactician.js';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import type { Card, HandState, SeatIndex } from '../src/core/types.js';
import { blackMaria, hearts } from '../src/games/index.js';
import { SHOOT_THE_MOON } from '../src/games/blackMaria.js';
import { mulberry32 } from '../src/modules/prng.js';
import { wouldWin } from '../src/modules/trickWinner.js';
import { botMove, playOut, standardRngPool } from '../src/sim/runner.js';
import { card, play, playingState } from './fixtures.js';

const points = (c: Card): number => (c.suit === 'hearts' ? 1 : c.suit === 'spades' && c.rank === 12 ? 13 : 0);
const heartsOf = (...ranks: number[]): Card[] => ranks.map((r) => card('hearts', r));
const rng = mulberry32(1);

/** Seat 0 to play to a trick, with `won` piles on the table. */
function spot(hand: Card[], plays: ReturnType<typeof play>[], won: Partial<Record<SeatIndex, Card[]>>): HandState {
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
const choose = (state: HandState): Card => tacticianBot.chooseCard({ state, def: hearts, seat: 0, rng });

describe('stopping a moon (Hearts)', () => {
  const shooting = { 1: heartsOf(2, 3, 4, 5, 6, 7) } as const;

  it('keeps its points off a trick the shooter is winning', () => {
    const hand = [card('spades', 12), card('hearts', 13), card('diamonds', 9), card('diamonds', 4)];
    const s = spot(hand, [play(1, card('clubs', 14)), play(2, card('clubs', 5)), play(3, card('clubs', 6))], { 1: [...shooting[1]] });
    // A low card of its long suit: the high one may yet take a trick from the shooter.
    expect(choose(s).id).toBe('diamonds-4');
    // With the points spread over two piles there is no moon to stop: the queen goes.
    const spread = spot(hand, [play(1, card('clubs', 14)), play(2, card('clubs', 5)), play(3, card('clubs', 6))], { 1: heartsOf(2, 3, 4), 2: heartsOf(5, 6, 7) });
    expect(choose(spread).id).toBe('spades-12');
  });

  it('discards so as to keep a card in every suit, and first from a suit the shooter is out of', () => {
    // Clubs led by the shooter, who is winning: diamonds are the long suit, so a low one goes and the lone spade stays.
    const hand = [card('hearts', 13), card('spades', 9), card('diamonds', 10), card('diamonds', 4)];
    const led = [play(1, card('clubs', 14)), play(2, card('clubs', 5)), play(3, card('clubs', 6))];
    const s = spot(hand, led, { 1: [...shooting[1]] });
    expect(choose(s).id).toBe('diamonds-4');
    // The shooter has shown out of spades: a spade can take nothing from it, so it goes first.
    const out = { leadSuit: 'spades' as const, trumpSuit: null, winner: 2 as SeatIndex, plays: [play(2, card('spades', 14)), play(1, card('diamonds', 2))] };
    expect(choose({ ...s, completedTricks: [...s.completedTricks.slice(1), out] }).id).toBe('spades-9');
  });

  it('puts them on a trick the shooter has already lost', () => {
    const hand = [card('spades', 12), card('hearts', 13), card('diamonds', 9), card('diamonds', 4)];
    const s = spot(hand, [play(1, card('clubs', 5)), play(2, card('clubs', 14)), play(3, card('clubs', 6))], { 1: [...shooting[1]] });
    expect(choose(s).id).toBe('spades-12');
  });

  it('takes a cheap trick with a point in it', () => {
    const hand = [card('hearts', 13), card('hearts', 8), card('diamonds', 4)];
    const s = spot(hand, [play(1, card('hearts', 12)), play(2, card('hearts', 9)), play(3, card('hearts', 10))], { 1: [...shooting[1]] });
    expect(choose(s).id).toBe('hearts-13');
  });

  it('plays low under the shooter, keeping the card that can stop a later trick', () => {
    const hand = [card('hearts', 13), card('hearts', 8), card('diamonds', 4)];
    const s = spot(hand, [play(1, card('hearts', 14)), play(2, card('hearts', 9)), play(3, card('hearts', 10))], { 1: [...shooting[1]] });
    expect(choose(s).id).toBe('hearts-8');
  });

  it('says nothing below the threshold or when the seat itself is short of half the points', () => {
    const hand = [card('spades', 12), card('diamonds', 9), card('diamonds', 4)];
    const plays = [play(1, card('clubs', 14)), play(2, card('clubs', 5)), play(3, card('clubs', 6))];
    const few = spot(hand, plays, { 1: heartsOf(...Array.from({ length: MOON_DEFEND_AT - 1 }, (_, i) => i + 2)) });
    expect(moonCard(few, 0, hand, points)).toBeNull();
    const mine = spot(hand, plays, { 0: heartsOf(2, 3, 4) });
    expect(soleHolder(mine, points)).toEqual({ seat: 0, taken: 3 });
    expect(moonCard(mine, 0, hand, points)).toBeNull();
  });
});

describe('finishing a moon (Hearts)', () => {
  it('cashes a boss side card, then keeps winning, once half the points are its own', () => {
    const hand = [card('clubs', 14), card('clubs', 3), card('hearts', 14), card('diamonds', 2)];
    const lead = spot(hand, [], { 0: [card('spades', 12), ...heartsOf(2)] });
    expect(choose(lead).id).toBe('clubs-14');
    const follow = spot([card('diamonds', 14), card('diamonds', 3), card('clubs', 2)], [play(3, card('diamonds', 10)), play(1, card('diamonds', 5)), play(2, card('hearts', 9))], {
      0: [card('spades', 12), ...heartsOf(2)],
    });
    expect(choose(follow).id).toBe('diamonds-14');
  });
});

describe('Black Maria', () => {
  const state = (on: boolean): HandState => {
    const dealt = dealHand(blackMaria, makeMatch(blackMaria, { houseRules: { [SHOOT_THE_MOON]: on } }), mulberry32(4));
    return dealt;
  };
  it('asks about the moon only with the house rule on', () => {
    expect(blackMaria.botHints.takeAllPays?.(state(false))).toBe(false);
    expect(blackMaria.botHints.takeAllPays?.(state(true))).toBe(true);
    expect(hearts.botHints.takeAllPays?.(state(false))).toBe(true);
  });
});

describe('the Forecaster', () => {
  it('plays the card that stops a shooter wherever the Tactician has one', () => {
    let seen = 0;
    for (let seed = 1; seed <= 40 && seen < 6; seed++) {
      const pool = standardRngPool(seed);
      let s = dealHand(hearts, makeMatch(hearts), mulberry32(seed));
      const bots = [tacticianBot, tacticianBot, tacticianBot, tacticianBot];
      while (s.phase.kind !== 'scoring') {
        if (s.phase.kind === 'playing') {
          const seat = s.phase.currentPlayer;
          const standing = tacticianStandingCard({ state: s, def: hearts, seat, rng: mulberry32(seed) });
          if (standing) {
            seen++;
            expect(forecasterBot.chooseCard({ state: s, def: hearts, seat, rng: mulberry32(seed + 5) }).id).toBe(standing.id);
          }
        }
        s = applyMove(hearts, s, botMove(hearts, bots, s, pool));
      }
    }
    expect(seen).toBeGreaterThan(0);
  });
});

describe('a seat that takes every trick it can', () => {
  // Plays its highest winning card, leads its highest card, never ducks.
  const greedy: BotStrategy = {
    id: 'greedy',
    name: 'Greedy',
    choosePass: (ctx) => [...ctx.state.hands[ctx.seat]].sort((a, b) => a.rank - b.rank).slice(0, 3),
    chooseCard: (ctx) => {
      const legal = ctx.def.legalMoves(ctx.state, ctx.seat);
      if (ctx.state.phase.kind !== 'playing') return legal[0]!;
      const trick = ctx.state.phase.trick;
      const winners = trick.plays.length === 0 ? legal : legal.filter((c) => wouldWin(c, trick, null));
      const pool = winners.length > 0 ? winners : legal.filter((c) => points(c) === 0);
      return [...(pool.length > 0 ? pool : legal)].sort((a, b) => (winners.length > 0 ? b.rank - a.rank : a.rank - b.rank))[0]!;
    },
  };
  it('rarely shoots the moon against three Tacticians', () => {
    let moons = 0;
    const HANDS = 300;
    for (let seed = 1; seed <= HANDS; seed++) {
      const final = playOut(hearts, [greedy, tacticianBot, tacticianBot, tacticianBot], dealHand(hearts, makeMatch(hearts), mulberry32(seed)), standardRngPool(seed));
      if (final.phase.kind === 'scoring' && final.phase.result.shotTheMoon === 0) moons++;
    }
    // Measured 2026-12-11: 13 of 300 with the defence, 104 of 300 without it.
    expect(moons).toBeLessThanOrEqual(25);
  });
});
