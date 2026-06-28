// Determinize for Bridge once the dummy is exposed (Stage 6a/6c). The dummy's
// hand is public; the declaring controller sees BOTH its hands. The seats we
// treat as known must keep their REAL cards, the hidden seats must fill to the
// right sizes, and all 52 cards must be conserved (the short-unknown-pool guard).

import { describe, expect, it } from 'vitest';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { mulberry32 } from '../src/modules/prng.js';
import { bridge } from '../src/games/bridge.js';
import { determinize } from '../src/modules/determinize.js';
import { bridgeSeatReward } from '../src/modules/scoring.js';
import type { Card, HandState, Move, SeatIndex } from '../src/core/types.js';

/** Drive a Bridge hand to a post-opening-lead state: 1NT by seat 0 (dummy = 2). */
function afterOpeningLead(seed: number): HandState {
  let s = dealHand(bridge, makeMatch(bridge), mulberry32(seed));
  const calls = [
    { seat: 0 as SeatIndex, call: { kind: 'bid', level: 1, strain: 'notrump' } as const },
    { seat: 1 as SeatIndex, call: { kind: 'pass' } as const },
    { seat: 2 as SeatIndex, call: { kind: 'pass' } as const },
    { seat: 3 as SeatIndex, call: { kind: 'pass' } as const },
  ];
  for (const c of calls) s = applyMove(bridge, s, { kind: 'call', seat: c.seat, call: c.call } as Move);
  if (s.phase.kind !== 'playing') throw new Error('expected playing');
  const leader = s.phase.currentPlayer;
  s = applyMove(bridge, s, { kind: 'play', seat: leader, card: bridge.legalMoves(s, leader)[0]! });
  return s; // contract 1NT, declarer 0, dummy 2, exposedSeat 2
}

const idsOf = (cards: readonly Card[]) => cards.map((c) => c.id);

/** Every card appears exactly once across the four hands + the current trick. */
function assertConserved(det: HandState): void {
  const all: string[] = [];
  for (const h of det.hands) all.push(...idsOf(h));
  if (det.phase.kind === 'playing') for (const p of det.phase.trick.plays) all.push(p.card.id);
  for (const wc of det.wonCards) all.push(...idsOf(wc));
  expect(new Set(all).size).toBe(all.length); // no duplicates
  expect(new Set(all).size).toBe(52); // all 52 cards present
}

describe('determinize: Bridge dummy is known once exposed', () => {
  it('a DEFENDER knows their own hand + the dummy; the other two are sampled', () => {
    const s = afterOpeningLead(7);
    expect(s.exposedSeat).toBe(2);
    const realDummy = idsOf(s.hands[2]);
    const realOwn = idsOf(s.hands[3]);

    const det = determinize(bridge, s, 3 as SeatIndex, mulberry32(11));
    expect(idsOf(det.hands[3])).toEqual(realOwn); // own hand untouched
    expect(idsOf(det.hands[2])).toEqual(realDummy); // dummy = real cards
    // Hidden seats filled to the right sizes.
    expect(det.hands[0]).toHaveLength(s.hands[0].length);
    expect(det.hands[1]).toHaveLength(s.hands[1].length);
    assertConserved(det);
  });

  it('the DECLARER knows BOTH declaring hands; only the two defenders are sampled', () => {
    const s = afterOpeningLead(7);
    const realDeclarer = idsOf(s.hands[0]);
    const realDummy = idsOf(s.hands[2]);

    const det = determinize(bridge, s, 0 as SeatIndex, mulberry32(13));
    expect(idsOf(det.hands[0])).toEqual(realDeclarer);
    expect(idsOf(det.hands[2])).toEqual(realDummy);
    assertConserved(det);
  });

  it('playing FROM the dummy seat still knows the declarer’s hand (declarer controls it)', () => {
    const s = afterOpeningLead(7);
    const realDeclarer = idsOf(s.hands[0]);
    // The declarer plays the dummy: determinize from the dummy's seat.
    const det = determinize(bridge, s, 2 as SeatIndex, mulberry32(17));
    expect(idsOf(det.hands[0])).toEqual(realDeclarer); // declarer's hand known
    expect(idsOf(det.hands[2])).toEqual(idsOf(s.hands[2])); // own (dummy) hand
    assertConserved(det);
  });

  it('many seeds: always feasible (no short-pool failure) and conserved', () => {
    const s = afterOpeningLead(7);
    for (let seed = 0; seed < 40; seed++) {
      for (const persp of [0, 1, 3] as SeatIndex[]) {
        const det = determinize(bridge, s, persp, mulberry32(seed * 31 + 3));
        assertConserved(det);
      }
    }
  });
});

describe('bridgeSeatReward: per-side signed reward', () => {
  // Build a scoring state with a chosen contract + tricks.
  function scored(declarerTricks: number, vul = false): HandState {
    let s = afterOpeningLead(7);
    // Fast-forward by fabricating a scoring state with the declarer's tricks.
    const filler = (n: number): Card[] => Array.from({ length: n }, (_, i) => ({ suit: 'clubs', rank: 2, id: `z-${i}` }));
    const wonCards = [filler(declarerTricks * 4), filler((13 - declarerTricks) * 4), [], []] as unknown as HandState['wonCards'];
    return {
      ...s,
      wonCards,
      declarerVulnerable: vul,
      phase: { kind: 'scoring', result: { handScores: [0, 0, 0, 0], raw: [0, 0, 0, 0], floored: [false, false, false, false], breakdown: [{}, {}, {}, {}] } },
    };
  }

  it('is positive for the declaring side when the contract makes, negative for defenders', () => {
    // 1NT (contract 7 tricks); take 8 → made.
    const s = scored(8);
    // Recompute scores via the scoring pipeline so handScores are populated.
    const withScores = { ...s, phase: { kind: 'scoring' as const, result: bridge.scoring(s) } };
    const declReward = bridgeSeatReward(withScores, withScores.contract!.declarer);
    const defReward = bridgeSeatReward(withScores, ([0, 1, 2, 3] as SeatIndex[]).find((x) => x !== withScores.contract!.declarer && x !== withScores.contract!.dummy)!);
    expect(declReward).toBeGreaterThan(0);
    expect(defReward).toBe(-declReward);
  });

  it('down 1 is a better declarer reward than down 5 (magnitude matters)', () => {
    const mk = (tricks: number) => {
      const s = scored(tricks);
      return { ...s, phase: { kind: 'scoring' as const, result: bridge.scoring(s) } };
    };
    const down1 = mk(6); // need 7, took 6
    const down5 = mk(2);
    const r1 = bridgeSeatReward(down1, down1.contract!.declarer);
    const r5 = bridgeSeatReward(down5, down5.contract!.declarer);
    expect(r1).toBeLessThan(0);
    expect(r5).toBeLessThan(0);
    expect(r1).toBeGreaterThan(r5); // -50 > -250
  });
});
