// Bridge contract scoring — known-answer vectors. This is the most error-prone
// numeric surface in the engine (doubled/redoubled ladders, game-on-doubled-
// score, NT 40/30 asymmetry, slam/insult). Lock the exact integers here before
// any integration depends on them. See STAGE6_BRIDGE_PLAN.md §7.

import { describe, expect, it } from 'vitest';
import {
  bridgeContractScore,
  bridgeScoring,
  composeScoring,
  undertrickPenalty,
} from '../src/modules/scoring.js';
import type {
  Card,
  Contract,
  Doubling,
  HandState,
  SeatIndex,
  SeatTuple,
  Strain,
} from '../src/core/types.js';

const C = (
  level: 1 | 2 | 3 | 4 | 5 | 6 | 7,
  strain: Strain,
  doubling: Doubling = 'none',
  declarer: SeatIndex = 0,
  dummy: SeatIndex = 2,
): Contract => ({ level, strain, doubling, declarer, dummy });

describe('bridgeContractScore: made contracts', () => {
  it('major game 4S = 420 NV / 620 Vul', () => {
    expect(bridgeContractScore(C(4, 'spades'), 10, false).side).toBe(420);
    expect(bridgeContractScore(C(4, 'spades'), 10, true).side).toBe(620);
  });

  it('3NT = 400 NV / 600 Vul', () => {
    expect(bridgeContractScore(C(3, 'notrump'), 9, false).side).toBe(400);
    expect(bridgeContractScore(C(3, 'notrump'), 9, true).side).toBe(600);
  });

  it('minor part-score 2C making = 90 (40 trick + 50 part-score)', () => {
    expect(bridgeContractScore(C(2, 'clubs'), 8, false).side).toBe(90);
  });

  it('5C minor game = 400 NV / 600 Vul (100 trick + game)', () => {
    expect(bridgeContractScore(C(5, 'clubs'), 11, false).side).toBe(400);
    expect(bridgeContractScore(C(5, 'clubs'), 11, true).side).toBe(600);
  });

  it('small slam 6NT NV = 990', () => {
    expect(bridgeContractScore(C(6, 'notrump'), 12, false).side).toBe(990);
  });

  it('grand slam 7NT Vul = 2220', () => {
    expect(bridgeContractScore(C(7, 'notrump'), 13, true).side).toBe(2220);
  });

  it('doubled into game: 2H X making NV = 470 (120 + 300 game + 50 insult)', () => {
    expect(bridgeContractScore(C(2, 'hearts', 'doubled'), 8, false).side).toBe(470);
  });

  it('redoubled into game: 1NT XX making NV = 160 trick + 300 game + 100 insult = 560', () => {
    expect(bridgeContractScore(C(1, 'notrump', 'redoubled'), 7, false).side).toBe(560);
  });

  it('overtricks undoubled: 4S +2 NV = 420 + 2*30 = 480', () => {
    expect(bridgeContractScore(C(4, 'spades'), 12, false).side).toBe(480);
  });

  it('NT overtricks are 30 each undoubled (not 40): 3NT +1 NV = 430', () => {
    expect(bridgeContractScore(C(3, 'notrump'), 10, false).side).toBe(430);
  });

  it('doubled overtricks ignore strain: 4S X +1 Vul = 240 + 500 + 50 + 200 = 990', () => {
    expect(bridgeContractScore(C(4, 'spades', 'doubled'), 11, true).side).toBe(990);
  });

  it('exactly making has zero overtrick points', () => {
    const r = bridgeContractScore(C(3, 'notrump'), 9, false);
    expect(r.breakdown.overtricks).toBe(0);
    expect(r.side).toBe(400);
  });
});

describe('bridgeContractScore: defeated contracts (positive penalty to defenders)', () => {
  it('undoubled NV: 4S down 3 = 150', () => {
    const r = bridgeContractScore(C(4, 'spades'), 7, false);
    expect(r.side).toBe(0);
    expect(r.defenders).toBe(150);
  });

  it('undoubled Vul: 4S down 2 = 200', () => {
    expect(bridgeContractScore(C(4, 'spades'), 8, true).defenders).toBe(200);
  });

  it('doubled NV ladder: 1C X down 1/2/3/4 = 100/300/500/800', () => {
    const d = (tricks: number) => bridgeContractScore(C(1, 'clubs', 'doubled'), tricks, false).defenders;
    expect(d(6)).toBe(100);
    expect(d(5)).toBe(300);
    expect(d(4)).toBe(500);
    expect(d(3)).toBe(800);
  });

  it('doubled Vul ladder: 1C X down 1/2/3 = 200/500/800', () => {
    const d = (tricks: number) => bridgeContractScore(C(1, 'clubs', 'doubled'), tricks, true).defenders;
    expect(d(6)).toBe(200);
    expect(d(5)).toBe(500);
    expect(d(4)).toBe(800);
  });

  it('redoubled = exactly 2× doubled: XX Vul down 3 = 1600', () => {
    expect(bridgeContractScore(C(1, 'clubs', 'redoubled'), 4, true).defenders).toBe(1600);
  });

  it('penalty ignores strain and level: 7NT X down 1 NV = 1C X down 1 NV = 100', () => {
    expect(bridgeContractScore(C(7, 'notrump', 'doubled'), 12, false).defenders).toBe(100);
    expect(bridgeContractScore(C(1, 'clubs', 'doubled'), 6, false).defenders).toBe(100);
  });
});

describe('undertrickPenalty (direct)', () => {
  it('doubled NV ladder', () => {
    expect([1, 2, 3, 4, 5].map((n) => undertrickPenalty(n, false, 'doubled'))).toEqual([100, 300, 500, 800, 1100]);
  });
  it('doubled Vul ladder', () => {
    expect([1, 2, 3, 4].map((n) => undertrickPenalty(n, true, 'doubled'))).toEqual([200, 500, 800, 1100]);
  });
  it('undoubled is linear', () => {
    expect(undertrickPenalty(3, false, 'none')).toBe(150);
    expect(undertrickPenalty(3, true, 'none')).toBe(300);
  });
});

// ─── Stage-level test (dual-write to partner seats) ─────────────────────────

const filler = (n: number): readonly Card[] =>
  Array.from({ length: n }, (_, i): Card => ({ suit: 'clubs', rank: 2, id: `f-${i}` }));

/** Build a scoring HandState where the declaring side won `declarerTricks` tricks. */
function handWith(contract: Contract | null, declarerTricks: number, vul = false): HandState {
  const declarer = contract?.declarer ?? 0;
  // Credit the declarer's tricks to the declarer seat and the rest to a
  // defender (seat 1, or seat 0 when seat 1 declares); content is irrelevant —
  // only floor(len/4) is read.
  const defenderSeat: SeatIndex = declarer === 1 ? 0 : 1;
  const wc: Card[][] = [[], [], [], []];
  wc[declarer] = [...filler(declarerTricks * 4)];
  wc[defenderSeat] = [...filler((13 - declarerTricks) * 4)];
  const wonCards = wc as unknown as SeatTuple<readonly Card[]>;
  return {
    handNumber: 1,
    dealer: 0,
    hands: [[], [], [], []],
    wonCards,
    trump: { suit: contract && contract.strain !== 'notrump' ? contract.strain : null, ineligible: null },
    breakStatus: {},
    completedTricks: [],
    bids: [null, null, null, null],
    phase: { kind: 'scoring', result: { handScores: [0, 0, 0, 0], raw: [0, 0, 0, 0], floored: [false, false, false, false], breakdown: [{}, {}, {}, {}] } },
    contract,
    declarerVulnerable: vul,
  };
}

describe('bridgeScoring stage', () => {
  const score = composeScoring([bridgeScoring]);

  it('made contract: both declaring seats equal, both defenders 0', () => {
    const r = score(handWith(C(4, 'spades', 'none', 0, 2), 10, false));
    expect(r.handScores[0]).toBe(420);
    expect(r.handScores[2]).toBe(420); // dummy partner
    expect(r.handScores[1]).toBe(0);
    expect(r.handScores[3]).toBe(0);
  });

  it('defeated contract: defenders get the penalty, declaring side 0', () => {
    const r = score(handWith(C(4, 'spades', 'doubled', 0, 2), 8, false)); // down 2 doubled NV = 300
    expect(r.handScores[0]).toBe(0);
    expect(r.handScores[2]).toBe(0);
    expect(r.handScores[1]).toBe(300);
    expect(r.handScores[3]).toBe(300);
  });

  it('partners always share the same cumulative value (matchWinners invariant)', () => {
    const r = score(handWith(C(3, 'notrump', 'none', 1, 3), 9, true));
    expect(r.handScores[1]).toBe(r.handScores[3]);
    expect(r.handScores[0]).toBe(r.handScores[2]);
  });

  it('passed-out (no contract) scores zero for all', () => {
    const r = score(handWith(null, 0));
    expect(r.handScores).toEqual([0, 0, 0, 0]);
    expect(r.breakdown[0]).toMatchObject({ passedOut: true });
  });
});
