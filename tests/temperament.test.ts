// A regular's temperament (bots/temperament.ts): drawn from the name alone,
// the same every time, spread over the whole pool of names with no level left
// out and none crowding the rest; and the bot worker's protocol plays a named
// seat with that temperament and an unnamed one with none.

import { describe, expect, it } from 'vitest';
import type { Card, HandState } from '../src/core/types.js';
import { setSeat } from '../src/core/types.js';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { fiveHundred } from '../src/games/index.js';
import { mulberry32 } from '../src/modules/prng.js';
import '../src/bots/allBotKits.js';
import { runBotRequest } from '../src/ui/workers/botProtocol.js';
import { card } from './fixtures.js';
import { NERVE_LEVELS, temperamentOf } from '../src/bots/temperament.js';
import { PYNCHON_NAMES } from '../src/ui/data/names.js';

describe('temperament by name', () => {
  it('is the same for the same name, and within the dial', () => {
    for (const name of PYNCHON_NAMES.slice(0, 60)) {
      const t = temperamentOf(name);
      expect(temperamentOf(name)).toEqual(t);
      expect(NERVE_LEVELS).toContain(t.nerve);
    }
  });

  it('spreads the pool over every level, about a fifth at each', () => {
    const counts = new Map<number, number>();
    for (const name of PYNCHON_NAMES) {
      const n = temperamentOf(name).nerve!;
      counts.set(n, (counts.get(n) ?? 0) + 1);
    }
    for (const level of NERVE_LEVELS) {
      const share = (counts.get(level) ?? 0) / PYNCHON_NAMES.length;
      expect(share).toBeGreaterThan(0.12);
      expect(share).toBeLessThan(0.28);
    }
  });

  it('the first regulars a new player meets are not all of one mind', () => {
    const first = PYNCHON_NAMES.slice(0, 44).map((n) => temperamentOf(n).nerve!);
    expect(first.some((n) => n > 0)).toBe(true);
    expect(first.some((n) => n < 0)).toBe(true);
    expect(first.some((n) => n === 0)).toBe(true);
  });
});

describe('the bot worker plays a named seat with its temperament', () => {
  // A misère hand with two dangerous cards (♥Q, ♦J), to call over a 7♠: a bid
  // for the bold, a pass for the even and the cautious (fiveHundredBidder.ts).
  const hand: Card[] = [
    card('spades', 5), card('spades', 7), card('spades', 9),
    card('clubs', 5), card('clubs', 6), card('clubs', 8),
    card('hearts', 4), card('hearts', 12),
    card('diamonds', 4), card('diamonds', 11),
  ];
  function toCall(): { state: HandState; seat: 0 | 1 | 2 | 3 } {
    let s = dealHand(fiveHundred, makeMatch(fiveHundred), mulberry32(41));
    if (s.phase.kind !== 'auction') throw new Error('expected an auction');
    s = applyMove(fiveHundred, s, { kind: 'call', seat: s.phase.toCall, call: { kind: 'bid', level: 7, strain: 'spades' } });
    if (s.phase.kind !== 'auction') throw new Error('expected an auction');
    const seat = s.phase.toCall;
    return { state: { ...s, hands: setSeat(s.hands, seat, hand) }, seat };
  }
  const bold = PYNCHON_NAMES.find((n) => temperamentOf(n).nerve === 1)!;
  const cautious = PYNCHON_NAMES.find((n) => temperamentOf(n).nerve === -1)!;
  const callOf = (name?: string) => {
    const { state, seat } = toCall();
    const reply = runBotRequest({ id: 1, strategyId: 'tactician', defId: 'fiveHundred', state, seat, rngState: 7, ...(name !== undefined ? { name } : {}) });
    if (!reply.ok || reply.move?.kind !== 'call') throw new Error('expected a call');
    return reply.move.call;
  };

  it('a bold name bids the misère an unnamed or a cautious seat leaves alone', () => {
    expect(callOf(bold)).toMatchObject({ kind: 'bid', misere: 'closed' });
    expect(callOf()).not.toMatchObject({ misere: 'closed' });
    expect(callOf(cautious)).not.toMatchObject({ misere: 'closed' });
  });
});
