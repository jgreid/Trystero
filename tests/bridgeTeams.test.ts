// Duplicate Bridge (IMPs): the other table (src/core/reference.ts), the teams IMP stage
// (bridgeTeamsScoring), fixed-length matches in boards (GameDef.matchLength),
// and every driver attaching the other table (sim runner, InProcessServer).

import { describe, expect, it } from 'vitest';
import { applyMove, dealHand, finalizeHand, makeMatch } from '../src/core/engine.js';
import { isDealOf, playReferenceTable, referenceSeed } from '../src/core/reference.js';
import type { HandState, ReferenceResult } from '../src/core/types.js';
import { bridge, bridgeImps, describeBridgeResult } from '../src/games/bridge.js';
import { mulberry32 } from '../src/modules/prng.js';
import { impsFromDiff } from '../src/modules/scoring.js';
import { tacticianBot } from '../src/bots/index.js';
import { botMove, playOut, standardRngPool, withOtherTable } from '../src/sim/runner.js';

const BOTS = [tacticianBot, tacticianBot, tacticianBot, tacticianBot] as const;

const deal = (seed: number): HandState => dealHand(bridgeImps, makeMatch(bridgeImps), mulberry32(seed));

/** Play a dealt board to scoring at this table, with no other table attached. */
function playHere(dealt: HandState, seed: number): HandState {
  const rng = standardRngPool(seed);
  let s = dealt;
  while (s.phase.kind !== 'scoring') s = applyMove(bridgeImps, s, botMove(bridgeImps, BOTS, s, rng));
  return s;
}

/** Re-score a finished board against a given other-table result. */
function rescore(scored: HandState, reference: ReferenceResult | undefined): HandState {
  const { reference: _drop, ...rest } = scored;
  const withRef: HandState = reference ? { ...rest, reference } : rest;
  return { ...withRef, phase: { kind: 'scoring', result: bridgeImps.scoring(withRef) } };
}

const nsNet = (s: HandState): number => {
  if (s.phase.kind !== 'scoring') throw new Error('not scored');
  const bd = s.phase.result.breakdown[0] as { tableResult?: number };
  return bd.tableResult!;
};

describe('the other table (reference.ts)', () => {
  it('referenceSeed is a pure function of the deal', () => {
    expect(referenceSeed(deal(5))).toBe(referenceSeed(deal(5)));
    expect(referenceSeed(deal(5))).not.toBe(referenceSeed(deal(6)));
  });

  it('isDealOf recognises a board mid-play and refuses another deal', () => {
    const dealt = deal(7);
    const rng = standardRngPool(1);
    let s = dealt;
    for (let i = 0; i < 30 && s.phase.kind !== 'scoring'; i++) s = applyMove(bridgeImps, s, botMove(bridgeImps, BOTS, s, rng));
    expect(isDealOf(dealt, s)).toBe(true);
    expect(isDealOf(deal(8), s)).toBe(false);
  });

  it('plays the same cards under raw Bridge scoring and leaves the dealt board untouched', () => {
    const dealt = deal(9);
    const before = JSON.stringify(dealt);
    const rng = standardRngPool(referenceSeed(dealt));
    const ref = playReferenceTable(bridgeImps, dealt, (d, s) => botMove(d, BOTS, s, rng));
    expect(JSON.stringify(dealt)).toBe(before);
    expect(ref.label.length).toBeGreaterThan(0);
    // Raw Bridge points: one side scores, the other is zero (or both zero on a pass-out).
    expect(Math.min(ref.handScores[0], ref.handScores[1])).toBe(0);
    expect(bridgeImps.referenceTable?.def).toBe(bridge);
  });
});

describe('bridgeTeamsScoring', () => {
  const scored = playHere(deal(11), 11);
  const here = nsNet(rescore(scored, { handScores: [0, 0, 0, 0], label: 'Passed out' }));

  it('a flat board scores no IMPs for either side', () => {
    const ref: ReferenceResult = {
      handScores: [Math.max(here, 0), Math.max(-here, 0), Math.max(here, 0), Math.max(-here, 0)],
      label: 'same',
    };
    const s = rescore(scored, ref);
    if (s.phase.kind !== 'scoring') throw new Error('not scored');
    expect(s.phase.result.handScores).toEqual([0, 0, 0, 0]);
    expect((s.phase.result.breakdown[1] as { comparedWith?: string }).comparedWith).toBe('table');
  });

  it('a 620 swing to N-S at the other table is 12 IMPs to E-W here', () => {
    const there = here + 620;
    const ref: ReferenceResult = {
      handScores: [Math.max(there, 0), Math.max(-there, 0), Math.max(there, 0), Math.max(-there, 0)],
      label: '4♠ by N, 10 tricks',
    };
    const s = rescore(scored, ref);
    if (s.phase.kind !== 'scoring') throw new Error('not scored');
    expect(impsFromDiff(620)).toBe(12);
    expect(s.phase.result.handScores).toEqual([0, 12, 0, 12]);
    const ew = s.phase.result.breakdown[1] as { otherTable?: string; tableResult?: number; otherTableResult?: number };
    expect(ew.otherTable).toBe('4♠ by N, 10 tricks');
    expect(ew.tableResult).toBe(-here);
    expect(ew.otherTableResult).toBe(-there);
  });

  it('without an other table it falls back to IMPs against zero, and says so', () => {
    const s = rescore(scored, undefined);
    if (s.phase.kind !== 'scoring') throw new Error('not scored');
    for (const bd of s.phase.result.breakdown) expect((bd as { comparedWith?: string }).comparedWith).toBe('zero');
  });
});

describe('matchLength "hands": a match is a fixed number of boards', () => {
  it('ends after targetScore boards, not on a score', () => {
    let match = makeMatch(bridgeImps, { targetScore: 3 });
    const rng = standardRngPool(3);
    for (let board = 1; board <= 3; board++) {
      const s = playOut(bridgeImps, BOTS, dealHand(bridgeImps, match, mulberry32(board)), rng);
      match = finalizeHand(bridgeImps, s, match);
      if (board < 3) expect(match.winners).toBeNull();
    }
    expect(match.winners).not.toBeNull();
    expect(match.winners!.length).toBeGreaterThan(0);
  });
});

describe('drivers attach the other table', () => {
  it('the runner attaches it once and plays it the same way every time', () => {
    const dealt = deal(13);
    const a = withOtherTable(bridgeImps, BOTS, dealt);
    const b = withOtherTable(bridgeImps, BOTS, dealt);
    expect(a.reference).toBeDefined();
    expect(a.reference).toEqual(b.reference);
    expect(withOtherTable(bridgeImps, BOTS, a)).toBe(a);
    expect(withOtherTable(bridge, BOTS, deal(13))).toEqual(deal(13));
  });

  it('a board the runner plays out is compared with the field, not zero', () => {
    const s = playOut(bridgeImps, BOTS, deal(17), standardRngPool(17));
    if (s.phase.kind !== 'scoring') throw new Error('not scored');
    expect((s.phase.result.breakdown[0] as { comparedWith?: string }).comparedWith).toBe('field');
  });
});

describe('describeBridgeResult: the other table’s one-line summary', () => {
  const base = playHere(deal(19), 19);
  const card = base.completedTricks[0]!.plays[0]!.card;
  // Declarer (S) holds ten tricks' worth of won cards; the rest hold none.
  const tenTricks = [Array<typeof card>(40).fill(card), [], [], []] as unknown as HandState['wonCards'];
  const scoredWith = (raw: [number, number, number, number]): HandState['phase'] => ({
    kind: 'scoring',
    result: { handScores: raw, raw, floored: [false, false, false, false], breakdown: [{}, {}, {}, {}] },
  });
  const board = (doubling: 'none' | 'doubled' | 'redoubled', phase: HandState['phase']): HandState => ({
    ...base,
    contract: { level: 4, strain: 'spades', doubling, declarer: 0, dummy: 2 },
    wonCards: tenTricks,
    phase,
  });

  it('names the contract, doubling, declarer, tricks and the N-S result with its sign', () => {
    expect(describeBridgeResult(board('none', scoredWith([620, 0, 620, 0])))).toBe('4♠ by S, 10 tricks, +620 N-S');
    expect(describeBridgeResult(board('doubled', scoredWith([0, 200, 0, 200])))).toBe('4♠X by S, 10 tricks, −200 N-S');
    expect(describeBridgeResult(board('redoubled', scoredWith([0, 0, 0, 0])))).toBe('4♠XX by S, 10 tricks, 0 N-S');
  });

  it('reads an unscored board as no score yet, and no contract as passed out', () => {
    expect(describeBridgeResult(board('none', { kind: 'complete' } as unknown as HandState['phase']))).toBe('4♠ by S, 10 tricks, 0 N-S');
    const { contract: _c, ...noContract } = base;
    expect(describeBridgeResult(noContract)).toBe('Passed out');
  });
});
