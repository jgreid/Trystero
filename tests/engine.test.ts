import { describe, expect, it } from 'vitest';
import { applyMove, dealHand, finalizeHand, makeMatch } from '../src/core/engine.js';
import { randomBot, tacticianBot } from '../src/bots/index.js';
import {
  hearts,
  ohHell,
  sloppySeconds,
  whist,
  wizard,
} from '../src/games/index.js';
import { mulberry32 } from '../src/modules/prng.js';
import type {
  BotStrategy,
} from '../src/bots/index.js';
import type {
  GameDef,
  HandState,
  Move,
  SeatIndex,
} from '../src/core/types.js';

const SEATS = [0, 1, 2, 3] as const;

/**
 * Plays one full hand to completion using the supplied bot for every seat.
 * Returns the final hand state (phase: scoring).
 */
function playHand(def: GameDef, bot: BotStrategy, seed: number): HandState {
  const rng = mulberry32(seed);
  const match = makeMatch(def);
  let state = dealHand(def, match, rng);

  let safety = 1000;
  while (state.phase.kind !== 'scoring' && safety-- > 0) {
    const move = nextMove(def, bot, state);
    state = applyMove(def, state, move);
  }
  if (safety <= 0) throw new Error(`playHand: ${def.id} did not terminate`);
  return state;
}

function nextMove(def: GameDef, bot: BotStrategy, state: HandState): Move {
  switch (state.phase.kind) {
    case 'bidding': {
      const seat = state.phase.bidder;
      const ctx = { state, def, seat, rng: mulberry32(state.phase.bidder + 1) };
      const bid = bot.chooseBid ? bot.chooseBid(ctx) : 0;
      return { kind: 'bid', seat, bid };
    }
    case 'passing': {
      // Find a seat that hasn't yet selected.
      const next = state.phase.pass.selections.findIndex((s) => s === null);
      if (next < 0) throw new Error('passing but all selected?');
      const seat = next as SeatIndex;
      const ctx = { state, def, seat, rng: mulberry32(seat + 100) };
      const cards = bot.choosePass ? bot.choosePass(ctx) : (state.hands[seat] ?? []).slice(0, def.passing?.passSize ?? 0);
      return { kind: 'passSelect', seat, cards };
    }
    case 'playing': {
      const seat = state.phase.currentPlayer;
      const ctx = { state, def, seat, rng: mulberry32(seat + 1000) };
      const card = bot.chooseCard(ctx);
      return { kind: 'play', seat, card };
    }
    case 'scoring':
      throw new Error('cannot move in scoring phase');
  }
}

describe('engine: hand completion', () => {
  for (const def of [sloppySeconds, whist, ohHell, hearts, wizard]) {
    it(`${def.id}: completes with random bot, all cards consumed`, () => {
      const state = playHand(def, randomBot, 42);
      expect(state.phase.kind).toBe('scoring');
      for (const seat of SEATS) {
        expect(state.hands[seat]).toHaveLength(0);
      }
      const totalWonCards = state.wonCards.reduce((s, h) => s + h.length, 0);
      expect(totalWonCards).toBe(def.handSize * 4);
    });

    it(`${def.id}: completes with tactician bot`, () => {
      const state = playHand(def, tacticianBot, 7);
      expect(state.phase.kind).toBe('scoring');
    });
  }
});

describe('engine: scoring invariants', () => {
  it('Whist hand scores sum to handSize', () => {
    const state = playHand(whist, randomBot, 1);
    if (state.phase.kind !== 'scoring') throw new Error('not scored');
    const total = state.phase.result.handScores.reduce((s, x) => s + x, 0);
    expect(total).toBe(whist.handSize);
  });

  it('Hearts hand scores sum to 26 (or 78 on a moon)', () => {
    const state = playHand(hearts, randomBot, 9);
    if (state.phase.kind !== 'scoring') throw new Error('not scored');
    const total = state.phase.result.handScores.reduce((s, x) => s + x, 0);
    expect(total === 26 || total === 78).toBe(true);
  });

  it('Oh Hell scores are all multiples of 10 (or 0)', () => {
    const state = playHand(ohHell, randomBot, 5);
    if (state.phase.kind !== 'scoring') throw new Error('not scored');
    for (const s of state.phase.result.handScores) {
      expect(s % 10).toBe(0);
    }
  });
});

describe('engine: match accumulation', () => {
  it('finalizeHand rolls hand scores into cumulative scores', () => {
    const def = whist;
    const rng = mulberry32(123);
    let match = makeMatch(def);
    const state = dealHand(def, match, rng);
    // Play to completion.
    let s = state;
    let safety = 1000;
    while (s.phase.kind !== 'scoring' && safety-- > 0) {
      s = applyMove(def, s, nextMove(def, randomBot, s));
    }
    match = finalizeHand(def, s, match);
    expect(match.cumulativeScores.reduce((a, b) => a + b, 0)).toBe(def.handSize);
  });
});

describe('engine: rejects illegal moves', () => {
  it('rejects out-of-turn play', () => {
    const rng = mulberry32(1);
    const match = makeMatch(whist);
    const state = dealHand(whist, match, rng);
    expect(state.phase.kind).toBe('playing');
    if (state.phase.kind !== 'playing') return;
    const wrongSeat = ((state.phase.currentPlayer + 1) % 4) as SeatIndex;
    const card = state.hands[wrongSeat]![0]!;
    expect(() =>
      applyMove(whist, state, { kind: 'play', seat: wrongSeat, card }),
    ).toThrow(/out of turn/);
  });

  it('rejects bidding when not in bidding phase', () => {
    const rng = mulberry32(1);
    const state = dealHand(whist, makeMatch(whist), rng);
    expect(() =>
      applyMove(whist, state, { kind: 'bid', seat: 0 as SeatIndex, bid: 3 }),
    ).toThrow(/not bidding/);
  });
});
