// Serialization round-trip tests.
//
// HandState and MatchState are plain data — no Maps, no Sets, no class
// instances except in transient bot-internal caches. They MUST round-trip
// through JSON cleanly for Stage 3 multiplayer (server-authoritative state
// over WebSocket) and for localStorage persistence.
//
// The Strategist's tree cache is intentionally not serialized — it's a bot's
// internal scratchpad, not part of the canonical game state.

import { describe, expect, it } from 'vitest';
import { applyMove, dealHand, finalizeHand, makeMatch } from '../src/core/engine.js';
import { tacticianBot } from '../src/bots/index.js';
import {
  hearts,
  ohHell,
  sloppySeconds,
  whist,
  wizard,
} from '../src/games/index.js';
import { mulberry32 } from '../src/modules/prng.js';
import type { HandState } from '../src/core/types.js';
import { nextMove, playHand } from './fixtures.js';

const roundTrip = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

describe('serialization: HandState round-trip per game', () => {
  for (const def of [sloppySeconds, whist, ohHell, hearts, wizard]) {
    it(`${def.id}: fresh deal round-trips`, () => {
      const rng = mulberry32(101);
      const state = dealHand(def, makeMatch(def), rng);
      const restored = roundTrip(state);
      expect(restored).toEqual(state);
    });

    it(`${def.id}: scoring-phase hand round-trips`, () => {
      const state = playHand(def, tacticianBot, 211);
      expect(state.phase.kind).toBe('scoring');
      const restored = roundTrip(state);
      expect(restored).toEqual(state);
      // The restored state is engine-acceptable for downstream calls.
      expect(restored.phase.kind).toBe('scoring');
    });

    it(`${def.id}: mid-trick state round-trips`, () => {
      const rng = mulberry32(31);
      let state = dealHand(def, makeMatch(def), rng);
      // Step forward a few moves so completedTricks is non-empty.
      let safety = 20;
      while (state.phase.kind !== 'playing' && safety-- > 0) {
        state = applyMove(def, state, nextMove(def, [tacticianBot, tacticianBot, tacticianBot, tacticianBot], state, 31));
      }
      // Now in 'playing' — apply 2 cards (still mid-trick).
      for (let i = 0; i < 2; i++) {
        state = applyMove(def, state, nextMove(def, [tacticianBot, tacticianBot, tacticianBot, tacticianBot], state, 31 + i));
      }
      const restored = roundTrip(state);
      expect(restored).toEqual(state);
    });
  }
});

describe('serialization: MatchState round-trip', () => {
  it('fresh match round-trips', () => {
    const m = makeMatch(whist);
    expect(roundTrip(m)).toEqual(m);
  });

  it('match after a finalized hand round-trips', () => {
    const state = playHand(whist, tacticianBot, 7);
    const m = finalizeHand(whist, state, makeMatch(whist));
    expect(roundTrip(m)).toEqual(m);
  });
});

describe('serialization: restored state is engine-acceptable', () => {
  it('can continue play from a restored mid-hand state', () => {
    const def = whist;
    const rng = mulberry32(57);
    let state = dealHand(def, makeMatch(def), rng);
    // Play half the hand.
    let count = 0;
    while (count < 20 && state.phase.kind !== 'scoring') {
      state = applyMove(def, state, nextMove(def, [tacticianBot, tacticianBot, tacticianBot, tacticianBot], state, 57));
      count++;
    }
    if (state.phase.kind === 'scoring') return; // hand finished early; skip
    const restored = roundTrip(state);
    // Continue play from restored state and verify it reaches scoring cleanly.
    while (restored.phase.kind !== 'scoring' && count < 200) {
      const m = nextMove(def, [tacticianBot, tacticianBot, tacticianBot, tacticianBot], restored, 57 + count);
      Object.assign(restored, applyMove(def, restored, m));
      count++;
    }
    expect((restored as HandState).phase.kind).toBe('scoring');
  });
});

describe('serialization: card identity preserved across round-trip', () => {
  it('hand cards keep their ids', () => {
    const rng = mulberry32(13);
    const state = dealHand(sloppySeconds, makeMatch(sloppySeconds), rng);
    const restoredIds = roundTrip(state).hands.flatMap((h) => h.map((c) => c.id));
    const origIds = state.hands.flatMap((h) => h.map((c) => c.id));
    expect(new Set(restoredIds)).toEqual(new Set(origIds));
    expect(restoredIds.length).toBe(52);
  });

  it('the Whist flipped-card holder survives a round-trip and the wire projection', async () => {
    const { projectHandFor } = await import('../src/wire/view.js');
    const state = dealHand(whist, makeMatch(whist), mulberry32(29));
    expect(state.trump.flippedCardHolder).toBe(state.dealer);
    expect(roundTrip(state).trump.flippedCardHolder).toBe(state.dealer);
    expect(roundTrip(projectHandFor(state, 2)).trump.flippedCardHolder).toBe(state.dealer);
    // Oh Hell / Wizard flip a top-of-deck card no hand holds: no holder.
    expect(dealHand(ohHell, makeMatch(ohHell), mulberry32(29)).trump.flippedCardHolder).toBeUndefined();
    expect(dealHand(wizard, makeMatch(wizard), mulberry32(29)).trump.flippedCardHolder).toBeUndefined();
  });

  it('Wizard specials keep their suit and id', () => {
    const rng = mulberry32(17);
    const state = dealHand(wizard, makeMatch(wizard), rng);
    const restored = roundTrip(state);
    const wizards = restored.hands.flat().filter((c) => c.suit === 'wizard');
    const jesters = restored.hands.flat().filter((c) => c.suit === 'jester');
    const inDeckWizards = state.hands.flat().filter((c) => c.suit === 'wizard').length;
    const inDeckJesters = state.hands.flat().filter((c) => c.suit === 'jester').length;
    expect(wizards.length).toBe(inDeckWizards);
    expect(jesters.length).toBe(inDeckJesters);
  });
});

