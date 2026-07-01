// Bridge IMP (duplicate) scoring: the conversion table and the swing-IMPs
// scoring stage / bridgeImps variant.

import { describe, expect, it } from 'vitest';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { mulberry32 } from '../src/modules/prng.js';
import { bridge, bridgeImps } from '../src/games/bridge.js';
import { impsFromDiff, impScale, bridgeContractScore, estimatePassoutPar } from '../src/modules/scoring.js';
import type { Card, Contract, HandState, SeatIndex } from '../src/core/types.js';

describe('bridgeImps: passed-out board runs the par-IMP scorer (engine path)', () => {
  // Regression: advanceFromAuction used to short-circuit a passed-out board to a
  // hard ZERO_SCORE_RESULT and never call def.scoring, making bridgeImpScoring's
  // documented passed-out par-IMP branch unreachable dead code.
  const passOut = (seed: number): HandState => {
    let hand = dealHand(bridgeImps, makeMatch(bridgeImps), mulberry32(seed));
    for (let i = 0; i < 4; i++) {
      if (hand.phase.kind !== 'auction') throw new Error('expected auction phase');
      hand = applyMove(bridgeImps, hand, { kind: 'call', seat: hand.phase.toCall, call: { kind: 'pass' } });
    }
    return hand;
  };

  it('scores the deal against par rather than a flat zero', () => {
    const hand = passOut(3);
    expect(hand.phase.kind).toBe('scoring');
    if (hand.phase.kind !== 'scoring') return;
    const bd0 = hand.phase.result.breakdown[0] as { passedOut?: boolean; parValue?: number };
    expect(bd0.passedOut).toBe(true);
    // parValue is written ONLY by bridgeImpScoring's passout branch; the old
    // ZERO_SCORE_RESULT breakdown had no such field.
    expect(typeof bd0.parValue).toBe('number');
  });

  it('awards par IMPs to the opponents when a game-values deal is passed out', () => {
    // Scan for a seed whose passed-out deal has game-or-better par, then assert
    // the board is not a wash (some side collects IMPs).
    let found = false;
    for (let seed = 1; seed <= 60 && !found; seed++) {
      const hand = passOut(seed);
      if (hand.phase.kind !== 'scoring') continue;
      const bd0 = hand.phase.result.breakdown[0] as { parValue?: number };
      if ((bd0.parValue ?? 0) > 0) {
        found = true;
        const total = hand.phase.result.handScores.reduce((s, x) => s + x, 0);
        expect(total).toBeGreaterThan(0);
      }
    }
    expect(found).toBe(true);
  });
});

describe('impsFromDiff: the standard IMP conversion table', () => {
  it('0 IMPs below 20 points', () => {
    for (const d of [0, 10, 19]) expect(impsFromDiff(d)).toBe(0);
  });
  it('matches the canonical table at the band boundaries', () => {
    const cases: [number, number][] = [
      [20, 1], [40, 1], [50, 2], [80, 2], [90, 3], [120, 3], [130, 4],
      [420, 9], [430, 10], [500, 11], [1100, 15], [1500, 17], [2000, 19],
      [3000, 22], [3990, 23], [4000, 24], [10000, 24],
    ];
    for (const [diff, imps] of cases) expect(impsFromDiff(diff)).toBe(imps);
  });
  it('is symmetric in the sign of the difference (uses |diff|)', () => {
    expect(impsFromDiff(-420)).toBe(9);
    expect(impsFromDiff(-1100)).toBe(15);
  });
  it('never exceeds 24 (the table ceiling)', () => {
    for (const d of [4000, 5000, 99999]) expect(impsFromDiff(d)).toBeLessThanOrEqual(24);
  });
});

describe('impScale: the continuous BBO-style IMP scale (tenths)', () => {
  it('is 0 at a 0 swing', () => {
    expect(impScale(0)).toBe(0);
  });
  it('agrees with the standard table exactly at every band lower bound', () => {
    const bounds: [number, number][] = [
      [20, 1], [50, 2], [90, 3], [130, 4], [370, 9], [430, 10], [500, 11],
      [600, 12], [1100, 15], [1500, 17], [2000, 19], [4000, 24],
    ];
    for (const [diff, imps] of bounds) {
      expect(impScale(diff)).toBeCloseTo(imps);
      expect(impScale(diff)).toBe(impsFromDiff(diff));
    }
  });
  it('reads in tenths between the band boundaries', () => {
    expect(impScale(420)).toBeCloseTo(9.8); // near the top of the 9-IMP band
    expect(impScale(620)).toBeCloseTo(12.1);
    expect(impScale(35)).toBeCloseTo(1.5); // halfway up the first band
  });
  it('is monotonically non-decreasing in the swing', () => {
    let prev = -1;
    for (let d = 0; d <= 4200; d += 25) {
      const v = impScale(d);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
  });
  it('caps at 24 and is symmetric in the sign of the swing', () => {
    expect(impScale(4000)).toBe(24);
    expect(impScale(99999)).toBe(24);
    expect(impScale(-420)).toBeCloseTo(impScale(420));
  });
});

/** A scoring-phase HandState for a contract + tricks, with real won-card counts. */
function scoringStateFor(contract: Contract, declarerTricks: number, vul: boolean): HandState {
  const base = dealHand(bridgeImps, makeMatch(bridgeImps), mulberry32(7));
  const trickCards = (n: number, tag: string): Card[] =>
    Array.from({ length: n * 4 }, (_, i) => ({ suit: 'clubs' as const, rank: 2, id: `${tag}-${i}` }));
  const aDefender = ([0, 1, 2, 3] as SeatIndex[]).find(
    (s) => s !== contract.declarer && s !== contract.dummy,
  )!;
  const wonCards: Card[][] = [[], [], [], []];
  wonCards[contract.declarer] = trickCards(declarerTricks, 'dec');
  wonCards[aDefender] = trickCards(13 - declarerTricks, 'def');
  return {
    ...base,
    contract,
    declarerVulnerable: vul,
    wonCards: wonCards as unknown as HandState['wonCards'],
    phase: { kind: 'scoring', result: { handScores: [0, 0, 0, 0], raw: [0, 0, 0, 0], floored: [false, false, false, false], breakdown: [{}, {}, {}, {}] } },
  };
}

const contract = (
  level: Contract['level'],
  strain: Contract['strain'],
  doubling: Contract['doubling'],
): Contract => ({ level, strain, doubling, declarer: 0 as SeatIndex, dummy: 2 as SeatIndex });

describe('bridgeImps scoring stage: swing-IMPs to the winning side', () => {
  it('awards a made game’s IMPs to the declaring side, 0 to defenders', () => {
    // 4♠ making exactly = 420 not vul. Whole-table IMPs = 9; the continuous
    // BBO-style scale reads 9.8 (420 sits near the top of the 9-IMP band).
    const s = scoringStateFor(contract(4, 'spades', 'none'), 10, false);
    const r = bridgeImps.scoring(s);
    expect(impsFromDiff(bridgeContractScore(contract(4, 'spades', 'none'), 10, false).side)).toBe(9);
    expect(r.handScores[0]).toBeCloseTo(impScale(420)); // declarer
    expect(r.handScores[0]).toBeCloseTo(9.8);
    expect(r.handScores[2]).toBeCloseTo(impScale(420)); // dummy — dual-write
    expect(r.handScores[1]).toBe(0); // defenders
    expect(r.handScores[3]).toBe(0);
  });

  it('awards a defeated contract’s IMPs to the defenders, 0 to declarer', () => {
    // 4♠ doubled down 3 vulnerable = 800 → 13.3 IMPs (BBO scale), to the defenders.
    const s = scoringStateFor(contract(4, 'spades', 'doubled'), 7, true);
    const penalty = bridgeContractScore(contract(4, 'spades', 'doubled'), 7, true).defenders;
    const r = bridgeImps.scoring(s);
    expect(r.handScores[1]).toBeCloseTo(impScale(penalty));
    expect(r.handScores[3]).toBeCloseTo(impScale(penalty));
    expect(r.handScores[0]).toBe(0);
    expect(r.handScores[2]).toBe(0);
    expect(r.handScores[1]).toBeGreaterThan(0);
  });

  it('a partscore yields fewer IMPs than a slam (the table compresses big swings)', () => {
    const partscore = bridgeImps.scoring(scoringStateFor(contract(2, 'hearts', 'none'), 8, false));
    const slam = bridgeImps.scoring(scoringStateFor(contract(6, 'notrump', 'none'), 12, true));
    expect(partscore.handScores[0]).toBeGreaterThan(0);
    expect(slam.handScores[0]).toBeGreaterThan(partscore.handScores[0]);
    // But the slam's raw points (1440) are ~16x the partscore's (110); the IMP
    // gap is far smaller — that's the variance compression IMPs exist for.
    expect(slam.handScores[0]).toBeLessThan(partscore.handScores[0] * 6);
  });

  it('IMP scores stay in [0, 24] per seat', () => {
    for (const lvl of [1, 4, 7] as Contract['level'][]) {
      for (const dbl of ['none', 'doubled', 'redoubled'] as Contract['doubling'][]) {
        for (const tricks of [0, 6, 13]) {
          const r = bridgeImps.scoring(scoringStateFor(contract(lvl, 'notrump', dbl), tricks, true));
          for (const seat of [0, 1, 2, 3] as SeatIndex[]) {
            expect(r.handScores[seat]).toBeGreaterThanOrEqual(0);
            expect(r.handScores[seat]).toBeLessThanOrEqual(24);
          }
        }
      }
    }
  });

  it('is registered as a distinct game from raw Bridge with an IMP target', () => {
    expect(bridgeImps.id).toBe('bridgeImps');
    expect(bridgeImps.defaultTargetScore).toBeLessThan(bridge.defaultTargetScore);
    // Same rules of play — shares the auction / partnerships / vulnerability seams.
    expect(bridgeImps.auction).toBe(bridge.auction);
    expect(bridgeImps.partnerships).toBe(bridge.partnerships);
    expect(bridgeImps.vulnerabilityForBoard).toBe(bridge.vulnerabilityForBoard);
  });
});

describe('estimatePassoutPar: the HCP ladder', () => {
  it('returns 0 below game values', () => {
    for (const hcp of [0, 12, 20, 24]) expect(estimatePassoutPar(hcp, false)).toBe(0);
  });
  it('returns a game value at ~25 HCP, vulnerability-adjusted', () => {
    expect(estimatePassoutPar(25, false)).toBe(420);
    expect(estimatePassoutPar(25, true)).toBe(620);
  });
  it('climbs to slam values', () => {
    expect(estimatePassoutPar(33, false)).toBe(980);
    expect(estimatePassoutPar(37, true)).toBe(2210);
  });
});

describe('bridgeImps passed-out boards: scored against an estimated par', () => {
  const card = (suit: Card['suit'], rank: number): Card => ({ suit, rank, id: `${suit}-${rank}` });
  const honors = (suit: Card['suit'], ranks: number[]): Card[] => ranks.map((r) => card(suit, r));

  /** A scoring-phase HandState for a passed-out board: no contract, hands intact. */
  function passoutState(hands: Card[][], vul: { ns: boolean; ew: boolean }): HandState {
    const base = dealHand(bridgeImps, makeMatch(bridgeImps), mulberry32(7));
    return {
      ...base,
      contract: null,
      vulnerability: vul,
      hands: hands as unknown as HandState['hands'],
      wonCards: [[], [], [], []] as unknown as HandState['wonCards'],
      phase: { kind: 'scoring', result: { handScores: [0, 0, 0, 0], raw: [0, 0, 0, 0], floored: [false, false, false, false], breakdown: [{}, {}, {}, {}] } },
    } as HandState;
  }

  it('a weak passout (neither side has game values) is a wash — 0 IMPs all round', () => {
    // Side N-S = 22 HCP, E-W = 10; both below the ~25 game threshold.
    const ns0 = honors('clubs', [14, 13]).concat(honors('hearts', [14])); // A K | A = 11
    const ns2 = honors('spades', [14, 13]).concat(honors('diamonds', [14])); // A K | A = 11  (N-S = 22)
    const ew1 = honors('hearts', [13, 12]); // K Q = 5
    const ew3 = honors('spades', [12, 11]).concat(honors('clubs', [12])); // Q J | Q = 5 (E-W = 10)
    const r = bridgeImps.scoring(passoutState([ns0, ew1, ns2, ew3], { ns: false, ew: false }));
    expect(r.handScores).toEqual([0, 0, 0, 0]);
    expect((r.breakdown[0] as { passedOut?: boolean }).passedOut).toBe(true);
  });

  it('passing out a vulnerable game concedes IMPs to the opponents', () => {
    // N-S = 26 HCP (game values), vulnerable. E-W wins the board vs par.
    const ns0 = honors('clubs', [14, 13]).concat(honors('hearts', [14, 12])); // A K | A Q = 13
    const ns2 = honors('spades', [14, 13]).concat(honors('diamonds', [14, 12])); // A K | A Q = 13 (N-S = 26)
    const ew1 = honors('hearts', [13]); // K = 3
    const ew3 = honors('spades', [12]); // Q = 2 (E-W = 5)
    const r = bridgeImps.scoring(passoutState([ns0, ew1, ns2, ew3], { ns: true, ew: false }));
    const expected = impScale(estimatePassoutPar(26, true)); // 620 → 12.1 IMPs (BBO scale)
    expect(expected).toBeCloseTo(12.1);
    expect(r.handScores[1]).toBeCloseTo(expected); // E-W (defending side wins the board)
    expect(r.handScores[3]).toBeCloseTo(expected);
    expect(r.handScores[0]).toBe(0); // N-S left their game unbid
    expect(r.handScores[2]).toBe(0);
  });

  it('awards fewer IMPs for a non-vulnerable game than a vulnerable one', () => {
    const ns0 = honors('clubs', [14, 13]).concat(honors('hearts', [14, 12])); // 13
    const ns2 = honors('spades', [14, 13]).concat(honors('diamonds', [14, 12])); // 13 (26)
    const ew1 = honors('hearts', [13]);
    const ew3 = honors('spades', [12]);
    const nonVul = bridgeImps.scoring(passoutState([ns0, ew1, ns2, ew3], { ns: false, ew: false }));
    expect(nonVul.handScores[1]).toBeCloseTo(impScale(420)); // 9.8
    expect(nonVul.handScores[1]).toBeLessThan(12);
  });

  it('assigns the IMPs to N-S when E-W is the side that passed out a game', () => {
    const ew1 = honors('clubs', [14, 13]).concat(honors('hearts', [14, 12])); // 13
    const ew3 = honors('spades', [14, 13]).concat(honors('diamonds', [14, 12])); // 13 (E-W = 26)
    const ns0 = honors('hearts', [13]);
    const ns2 = honors('spades', [12]);
    const r = bridgeImps.scoring(passoutState([ns0, ew1, ns2, ew3], { ns: false, ew: true }));
    const expected = impScale(estimatePassoutPar(26, true)); // E-W vulnerable
    expect(r.handScores[0]).toBeCloseTo(expected); // N-S wins the board
    expect(r.handScores[2]).toBeCloseTo(expected);
    expect(r.handScores[1]).toBe(0);
    expect(r.handScores[3]).toBe(0);
  });
});
