// Pass-memory (finding #10): a Hearts player knows exactly which cards they
// passed and to whom, and those cards sit in the recipient's hand until played.
// The engine records this on `HandState.passLog`; `determinize` uses the
// perspective's own entry so MC bots stop scattering their own passed cards
// across every opponent. The record is server-side/local only — never projected.

import { describe, expect, it } from 'vitest';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { determinize } from '../src/modules/determinize.js';
import { projectHandFor } from '../src/wire/view.js';
import { hearts, whist } from '../src/games/index.js';
import { mulberry32 } from '../src/modules/prng.js';
import type { Card, HandState, SeatIndex } from '../src/core/types.js';

const ids = (cards: readonly Card[]): Set<string> => new Set(cards.map((c) => c.id));
const has = (cards: readonly Card[], c: Card): boolean => cards.some((x) => x.id === c.id);

/**
 * Deal a Hearts hand (hand 1 passes LEFT: seat s → seat s+1) and commit every
 * seat's pass (its first 3 cards), landing in the playing phase. Returns the
 * post-swap state and what each seat passed.
 */
function heartsAfterPass(seed: number): { state: HandState; passed: Card[][] } {
  let state = dealHand(hearts, makeMatch(hearts), mulberry32(seed));
  if (state.phase.kind !== 'passing') throw new Error('expected passing phase');
  expect(state.phase.pass.direction).toBe('left');
  const passed: Card[][] = [[], [], [], []];
  // Hands don't change until all four commit, so each slice reads the dealt hand.
  for (const seat of [0, 1, 2, 3] as const) {
    const cards = state.hands[seat].slice(0, 3);
    passed[seat] = cards;
    state = applyMove(hearts, state, { kind: 'passSelect', seat, cards });
  }
  if (state.phase.kind !== 'playing') throw new Error('expected playing after swap');
  return { state, passed };
}

describe('engine: passLog records each seat’s outgoing pass', () => {
  it('records recipients (left rotation) and the passed cards, which land with the recipient', () => {
    const { state, passed } = heartsAfterPass(42);
    expect(state.passLog).toBeDefined();
    const log = state.passLog!;
    // Left: seat s passes to (s+1)%4.
    expect(log[0]?.to).toBe(1);
    expect(log[1]?.to).toBe(2);
    expect(log[2]?.to).toBe(3);
    expect(log[3]?.to).toBe(0);
    for (const seat of [0, 1, 2, 3] as const) {
      expect(ids(log[seat]!.cards)).toEqual(ids(passed[seat]!));
      // The passed cards are physically in the recipient's hand now.
      const recipient = ((seat + 1) % 4) as SeatIndex;
      for (const c of passed[seat]!) expect(has(state.hands[recipient], c)).toBe(true);
    }
  });

  it('is absent on a "hold" hand (no passing phase)', () => {
    // Hearts hand 4 holds (direction 'none') — it deals straight into playing.
    const match = { ...makeMatch(hearts), handNumber: 3 as number, dealer: 2 as SeatIndex };
    const state = dealHand(hearts, match, mulberry32(7));
    expect(state.handNumber).toBe(4);
    expect(state.phase.kind).toBe('playing');
    expect(state.passLog).toBeUndefined();
  });

  it('is absent for a game with no passing (Whist)', () => {
    const state = dealHand(whist, makeMatch(whist), mulberry32(3));
    expect(state.passLog).toBeUndefined();
  });
});

describe('determinize: seats the perspective’s own passed cards with the recipient', () => {
  it('always places all unplayed passed cards with the known recipient, never elsewhere', () => {
    const { state, passed } = heartsAfterPass(42);
    const myPassed = passed[0]!; // seat 0 passed these to seat 1
    // Sanity: seat 0 no longer holds them; seat 1 does.
    for (const c of myPassed) {
      expect(has(state.hands[0], c)).toBe(false);
      expect(has(state.hands[1], c)).toBe(true);
    }
    for (let i = 0; i < 30; i++) {
      const det = determinize(hearts, state, 0 as SeatIndex, mulberry32(1000 + i));
      for (const c of myPassed) {
        expect(has(det.hands[1], c)).toBe(true); // recipient holds it in every world
        expect(has(det.hands[0], c)).toBe(false); // we passed it away
        expect(has(det.hands[2], c)).toBe(false); // never scattered to others
        expect(has(det.hands[3], c)).toBe(false);
      }
      expect(det.hands.map((h) => h.length)).toEqual([13, 13, 13, 13]);
      const all = det.hands.flat().map((c) => c.id);
      expect(new Set(all).size).toBe(52); // no duplicates / losses
    }
  });

  it('stops constraining a passed card once it has been played (in wonCards)', () => {
    const { state, passed } = heartsAfterPass(42);
    const myPassed = passed[0]!;
    const played = myPassed[0]!; // pretend the recipient has since played this one
    const rest = myPassed.slice(1); // still in the recipient's hand

    // Synthetic post-play state: `played` moves from seat 1's hand into a won
    // pile; conservation (52 cards across hands+piles) is preserved.
    const playedState: HandState = {
      ...state,
      hands: [
        state.hands[0],
        state.hands[1].filter((c) => c.id !== played.id),
        state.hands[2],
        state.hands[3],
      ],
      wonCards: [state.wonCards[0], [played], state.wonCards[2], state.wonCards[3]],
    };

    for (let i = 0; i < 20; i++) {
      const det = determinize(hearts, playedState, 0 as SeatIndex, mulberry32(2000 + i));
      // The played card is accounted for in the won pile, never re-dealt to a hand.
      for (const seat of [0, 1, 2, 3] as const) expect(has(det.hands[seat], played)).toBe(false);
      // The still-unplayed passed cards remain pinned to the recipient.
      for (const c of rest) {
        expect(has(det.hands[1], c)).toBe(true);
        expect(has(det.hands[2], c)).toBe(false);
        expect(has(det.hands[3], c)).toBe(false);
      }
      const all = det.hands.flat().map((c) => c.id);
      expect(new Set(all).size).toBe(all.length); // still conservation-clean
    }
  });

  it('survives a JSON round-trip (persistence-equivalent) with identical behavior', () => {
    const { state, passed } = heartsAfterPass(99);
    const revived = JSON.parse(JSON.stringify(state)) as HandState;
    expect(revived.passLog).toEqual(state.passLog);
    const det = determinize(hearts, revived, 0 as SeatIndex, mulberry32(5));
    for (const c of passed[0]!) expect(has(det.hands[1], c)).toBe(true);
  });
});

describe('privacy: passLog is never projected onto the wire', () => {
  it('is absent from every seat’s PlayerView', () => {
    const { state } = heartsAfterPass(42);
    expect(state.passLog).toBeDefined(); // present in the authoritative state
    for (const seat of [0, 1, 2, 3] as const) {
      const view = projectHandFor(state, seat);
      // A client never learns any seat's pass — not even its own goes over the wire.
      expect('passLog' in view).toBe(false);
    }
  });
});
