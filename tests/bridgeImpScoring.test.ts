// Bridge IMP (duplicate) scoring: the conversion table and the swing-IMPs
// scoring stage / bridgeImps variant.

import { describe, expect, it } from 'vitest';
import { dealHand, makeMatch } from '../src/core/engine.js';
import { mulberry32 } from '../src/modules/prng.js';
import { bridge, bridgeImps } from '../src/games/bridge.js';
import { impsFromDiff, bridgeContractScore } from '../src/modules/scoring.js';
import type { Card, Contract, HandState, SeatIndex } from '../src/core/types.js';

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
    // 4♠ making exactly = 420 not vul → 9 IMPs.
    const s = scoringStateFor(contract(4, 'spades', 'none'), 10, false);
    const r = bridgeImps.scoring(s);
    expect(impsFromDiff(bridgeContractScore(contract(4, 'spades', 'none'), 10, false).side)).toBe(9);
    expect(r.handScores[0]).toBe(9); // declarer
    expect(r.handScores[2]).toBe(9); // dummy — dual-write
    expect(r.handScores[1]).toBe(0); // defenders
    expect(r.handScores[3]).toBe(0);
  });

  it('awards a defeated contract’s IMPs to the defenders, 0 to declarer', () => {
    // 4♠ doubled down 3 vulnerable = 800 → 13 IMPs, to the defenders.
    const s = scoringStateFor(contract(4, 'spades', 'doubled'), 7, true);
    const penalty = bridgeContractScore(contract(4, 'spades', 'doubled'), 7, true).defenders;
    const r = bridgeImps.scoring(s);
    expect(r.handScores[1]).toBe(impsFromDiff(penalty));
    expect(r.handScores[3]).toBe(impsFromDiff(penalty));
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
