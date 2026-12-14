// Tempo, the third temperament dial (bots/tempo.ts). Covers: what counts as a
// forcing lead (a trump where there is one; in Hearts a spade under the queen
// while she is in another hand; nothing once a trick is under way), and the
// choice a seat's tempo makes among the leads the search read: only on lead,
// only among leads within the band of the best, never for an even seat.

import { describe, expect, it } from 'vitest';
import type { Card, HandState, SeatIndex } from '../src/core/types.js';
import { hearts, whist } from '../src/games/index.js';
import { TEMPO_Z, forcingLead, tempoLead, type LeadReading } from '../src/bots/tempo.js';
import { NERVE_LEVELS, temperamentOf } from '../src/bots/temperament.js';
import { PYNCHON_NAMES } from '../src/bots/regulars.js';
import { card } from './fixtures.js';

const SEAT = 0 as SeatIndex;
/** A hand in play with `seat 0` holding `hand`; `led` cards already on the trick, `gone` already played. */
const playing = (trump: Card['suit'] | null, hand: readonly Card[], led: readonly Card[] = [], gone: readonly Card[] = []): HandState =>
  ({
    phase: { kind: 'playing', trick: { plays: led.map((c, i) => ({ seat: i + 1, card: c })) }, currentPlayer: 0, tricksPlayed: 0 },
    trump: { suit: trump, ineligible: null },
    hands: [hand, [], [], []],
    completedTricks: gone.length ? [{ plays: gone.map((c, i) => ({ seat: i, card: c })), leadSuit: gone[0]!.suit, trumpSuit: trump, winner: 0 }] : [],
  }) as unknown as HandState;

const S = (rank: number): Card => card('spades', rank);
const D = (rank: number): Card => card('diamonds', rank);

describe('a forcing lead', () => {
  it('is a trump where the hand has a trump suit', () => {
    const state = playing('spades', [S(5), D(14)]);
    expect(forcingLead(whist, state, SEAT, S(5))).toBe(true);
    expect(forcingLead(whist, state, SEAT, D(14))).toBe(false);
  });

  it('in Hearts is a spade under the queen while another hand holds her', () => {
    const state = playing(null, [S(5), S(14), D(3)]);
    expect(forcingLead(hearts, state, SEAT, S(5))).toBe(true);
    expect(forcingLead(hearts, state, SEAT, S(14))).toBe(false);
    expect(forcingLead(hearts, state, SEAT, D(3))).toBe(false);
  });

  it('is nothing in Hearts once the queen has gone, or while the seat holds her itself', () => {
    expect(forcingLead(hearts, playing(null, [S(5)], [], [S(12), S(2), S(3), S(4)]), SEAT, S(5))).toBe(false);
    expect(forcingLead(hearts, playing(null, [S(5), S(12)]), SEAT, S(5))).toBe(false);
  });

  it('is nothing for a seat following to a trick', () => {
    expect(forcingLead(whist, playing('spades', [S(5)], [D(9)]), SEAT, S(5))).toBe(false);
  });
});

describe('the lead a tempo chooses', () => {
  const state = playing('spades', [S(5), D(14), D(3)]);
  const reading = (c: Card, mean: number, se = 1): LeadReading => ({ card: c, mean, se });
  const waiting = reading(D(14), 0, 0);
  const close = reading(S(5), -0.9 * TEMPO_Z);
  const far = reading(S(5), -1.1 * TEMPO_Z);

  it('an even seat plays the search\'s choice', () => {
    expect(tempoLead(whist, state, SEAT, 0, waiting, [waiting, close])).toBe(waiting.card);
  });

  it('a forcing seat takes the trump lead the play-outs cannot tell from the best', () => {
    expect(tempoLead(whist, state, SEAT, 1, waiting, [waiting, close])).toBe(close.card);
  });

  it('and leaves it when it reads worse than the band allows', () => {
    expect(tempoLead(whist, state, SEAT, 1, waiting, [waiting, far])).toBe(waiting.card);
    // Half the tempo, half the band.
    expect(tempoLead(whist, state, SEAT, 0.5, waiting, [waiting, close])).toBe(waiting.card);
  });

  it('a waiting seat leaves a trump lead for a side lead as close, taking the best of them', () => {
    const trump = reading(S(5), 0.4);
    const side = reading(D(14), 0.1);
    const worseSide = reading(D(3), 0);
    expect(tempoLead(whist, state, SEAT, -1, trump, [side, worseSide, trump])).toBe(side.card);
    expect(tempoLead(whist, state, SEAT, 1, trump, [side, worseSide, trump])).toBe(trump.card);
  });

  it('has no say when the seat is following', () => {
    const following = playing('spades', [S(5), D(14)], [D(9)]);
    expect(tempoLead(whist, following, SEAT, 1, waiting, [waiting, close])).toBe(waiting.card);
  });
});

describe('a regular\'s tempo', () => {
  it('is drawn from the name on the same five steps, about a fifth at each', () => {
    const counts = new Map<number, number>();
    for (const name of PYNCHON_NAMES) {
      const t = temperamentOf(name).tempo!;
      counts.set(t, (counts.get(t) ?? 0) + 1);
    }
    for (const level of NERVE_LEVELS) {
      const share = (counts.get(level) ?? 0) / PYNCHON_NAMES.length;
      expect(share).toBeGreaterThan(0.12);
      expect(share).toBeLessThan(0.28);
    }
  });

  it('is drawn apart from nerve and aim: every pairing with each turns up', () => {
    const withNerve = new Set(PYNCHON_NAMES.map((n) => `${temperamentOf(n).nerve}/${temperamentOf(n).tempo}`));
    const withAim = new Set(PYNCHON_NAMES.map((n) => `${temperamentOf(n).aim}/${temperamentOf(n).tempo}`));
    expect(withNerve.size).toBe(NERVE_LEVELS.length ** 2);
    expect(withAim.size).toBe(NERVE_LEVELS.length ** 2);
  });
});
