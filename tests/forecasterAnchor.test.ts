// The Forecaster's anchor (src/bots/forecaster.ts): its card play starts from
// the Tactician's card and leaves it only for a card measured better on the
// sampled deals. Covered here: where no card can be better (a game whose
// search reward is the same whatever happens), the Forecaster plays the
// Tactician's card at every decision of a hand; and where one card is plainly
// better it still finds it. Strength itself is tests/botStrength.test.ts and
// the Arena (lab/bot-experiments.md).

import { describe, expect, it } from 'vitest';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import type { Card, GameDef, HandState, SeatIndex } from '../src/core/types.js';
import { forecasterBot, tacticianBot } from '../src/bots/index.js';
import { tacticianPlayoutCard } from '../src/bots/tactician.js';
import { cutthroatWhist, euchre, hearts } from '../src/games/index.js';
import { mulberry32 } from '../src/modules/prng.js';
import { actorOf, botMove, standardRngPool } from '../src/sim/runner.js';

/** Play a hand with Tacticians, calling `at` before every card. */
function eachCardDecision(def: GameDef, seed: number, at: (state: HandState, seat: SeatIndex) => void): void {
  const bots = [tacticianBot, tacticianBot, tacticianBot, tacticianBot];
  const rng = standardRngPool(seed);
  let state = dealHand(def, makeMatch(def), mulberry32(seed));
  for (let step = 0; step < 400 && state.phase.kind !== 'scoring'; step++) {
    if (state.phase.kind === 'playing') at(state, actorOf(state).seat);
    state = applyMove(def, state, botMove(def, bots, state, rng));
  }
  expect(state.phase.kind).toBe('scoring');
}

describe('the Forecaster is anchored on the Tactician’s card', () => {
  it.each([
    ['cutthroatWhist', cutthroatWhist],
    ['euchre', euchre],
    ['hearts', hearts],
  ] as const)('%s: with nothing to gain it plays the Tactician’s card every time', (_id, base) => {
    const flat: GameDef = { ...base, botHints: { ...base.botHints, seatReward: () => 1 } };
    let decisions = 0;
    eachCardDecision(flat, 11, (state, seat) => {
      const want: Card = tacticianPlayoutCard({ state, def: flat, seat, rng: mulberry32(seat * 7 + 13) });
      const got = forecasterBot.chooseCard({ state, def: flat, seat, rng: mulberry32(99 + decisions) });
      expect(got.id).toBe(want.id);
      decisions++;
    });
    expect(decisions).toBeGreaterThan(10);
  });

  it('it still leaves the anchor for a card that is plainly better', () => {
    // The reward pays a seat for having played the highest card it was dealt:
    // every deal agrees, so the gain is certain and the Forecaster must take it
    // whenever that card is legal and the Tactician would have kept it.
    let left = 0;
    eachCardDecision(cutthroatWhist, 5, (state, seat) => {
      const hand = state.hands[seat] ?? [];
      if (hand.length < 13) return; // each seat's first card only
      const top = [...hand].sort((a, b) => b.rank - a.rank || a.id.localeCompare(b.id))[0]!;
      const pays: GameDef = {
        ...cutthroatWhist,
        botHints: {
          ...cutthroatWhist.botHints,
          seatReward: (end, s) => (s === seat && !(end.hands[s] ?? []).some((c) => c.id === top.id) && firstCardOf(end, s) === top.id ? 5 : 0),
        },
      };
      const legal = pays.legalMoves(state, seat);
      if (!legal.some((c) => c.id === top.id)) return;
      const got = forecasterBot.chooseCard({ state, def: pays, seat, rng: mulberry32(7) });
      expect(got.id).toBe(top.id);
      left++;
    });
    expect(left).toBeGreaterThan(0);
  });
});

/** The id of the first card `seat` played this hand. */
function firstCardOf(end: HandState, seat: SeatIndex): string | undefined {
  for (const t of end.completedTricks) {
    const p = t.plays.find((x) => x.seat === seat);
    if (p) return p.card.id;
  }
  return undefined;
}
