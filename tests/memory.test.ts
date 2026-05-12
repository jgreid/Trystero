import { describe, expect, it } from 'vitest';
import type { Card, HandState, SeatIndex } from '../src/core/types.js';
import { computeTableMemory, voidCount } from '../src/modules/memory.js';

const card = (suit: Card['suit'], rank: number, idSuffix = ''): Card => ({
  suit,
  rank,
  id: `${suit}-${rank}${idSuffix}`,
});

function stateWithTricks(completedTricks: HandState['completedTricks']): HandState {
  return {
    handNumber: 1,
    dealer: 0 as SeatIndex,
    hands: [[], [], [], []],
    wonCards: [[], [], [], []],
    trump: { suit: 'spades', ineligible: null },
    breakStatus: {},
    completedTricks,
    bids: [null, null, null, null],
    phase: { kind: 'playing', trick: { leadSuit: null, plays: [] }, currentPlayer: 0 as SeatIndex, tricksPlayed: completedTricks.length },
  };
}

describe('computeTableMemory', () => {
  it('infers void when a seat plays off-suit', () => {
    // Seat 1 was led hearts, played a club → void in hearts.
    const state = stateWithTricks([
      {
        plays: [
          { seat: 0 as SeatIndex, card: card('hearts', 5) },
          { seat: 1 as SeatIndex, card: card('clubs', 4) },
          { seat: 2 as SeatIndex, card: card('hearts', 14) },
          { seat: 3 as SeatIndex, card: card('hearts', 9) },
        ],
        leadSuit: 'hearts',
        trumpSuit: 'spades',
        winner: 2 as SeatIndex,
      },
    ]);
    const mem = computeTableMemory(state);
    expect(mem.voids[1]?.hearts).toBe(true);
    expect(mem.voids[0]?.hearts).toBe(false);
    expect(mem.voids[2]?.hearts).toBe(false);
  });

  it('does not infer void from a special-card off-suit play', () => {
    // Wizard mode: seat 1 played a jester when hearts was led. This is always
    // legal — it does not imply void in hearts.
    const state = stateWithTricks([
      {
        plays: [
          { seat: 0 as SeatIndex, card: card('hearts', 5) },
          { seat: 1 as SeatIndex, card: card('jester', 0, '-1') },
          { seat: 2 as SeatIndex, card: card('hearts', 14) },
          { seat: 3 as SeatIndex, card: card('hearts', 9) },
        ],
        leadSuit: 'hearts',
        trumpSuit: 'spades',
        winner: 2 as SeatIndex,
      },
    ]);
    const mem = computeTableMemory(state);
    expect(mem.voids[1]?.hearts).toBe(false);
  });

  it('counts remaining cards correctly excluding specials', () => {
    const state = stateWithTricks([
      {
        plays: [
          { seat: 0 as SeatIndex, card: card('hearts', 5) },
          { seat: 1 as SeatIndex, card: card('wizard', 15, '-1') },
          { seat: 2 as SeatIndex, card: card('hearts', 14) },
          { seat: 3 as SeatIndex, card: card('hearts', 9) },
        ],
        leadSuit: 'hearts',
        trumpSuit: 'spades',
        winner: 1 as SeatIndex,
      },
    ]);
    const mem = computeTableMemory(state);
    expect(mem.remainingBySuit.hearts).toBe(10); // 13 - 3
    expect(mem.remainingBySuit.spades).toBe(13); // untouched
  });

  it('does not infer voids from a wizard-led trick', () => {
    const state = stateWithTricks([
      {
        plays: [
          { seat: 0 as SeatIndex, card: card('wizard', 15, '-1') },
          { seat: 1 as SeatIndex, card: card('clubs', 4) },
          { seat: 2 as SeatIndex, card: card('hearts', 14) },
          { seat: 3 as SeatIndex, card: card('hearts', 9) },
        ],
        leadSuit: 'wizard',
        trumpSuit: 'spades',
        winner: 0 as SeatIndex,
      },
    ]);
    const mem = computeTableMemory(state);
    for (const seat of [0, 1, 2, 3] as const) {
      for (const suit of ['clubs', 'diamonds', 'hearts', 'spades'] as const) {
        expect(mem.voids[seat]?.[suit]).toBe(false);
      }
    }
  });

  it('voidCount aggregates correctly', () => {
    const state = stateWithTricks([
      {
        plays: [
          { seat: 0 as SeatIndex, card: card('hearts', 5) },
          { seat: 1 as SeatIndex, card: card('clubs', 4) },
          { seat: 2 as SeatIndex, card: card('hearts', 14) },
          { seat: 3 as SeatIndex, card: card('spades', 2) },
        ],
        leadSuit: 'hearts',
        trumpSuit: 'spades',
        winner: 2 as SeatIndex,
      },
    ]);
    const mem = computeTableMemory(state);
    // Seats 1 and 3 are void in hearts. From seat 0's perspective: voids in hearts = 2.
    expect(voidCount(mem, 'hearts', 0 as SeatIndex)).toBe(2);
  });
});
