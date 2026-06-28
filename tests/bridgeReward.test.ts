// The bridge search-bot reward must stay in [0, mctsRewardScale] so UCB1's
// exploit term never goes negative — even for doubled/redoubled contracts set
// many tricks, whose signed per-side swing (bridgeSeatReward) reaches ±7600,
// well outside the ±3000 the constants assume. terminalReward clamps the tail.

import { describe, expect, it } from 'vitest';
import { dealHand, makeMatch } from '../src/core/engine.js';
import { mulberry32 } from '../src/modules/prng.js';
import { bridge } from '../src/games/bridge.js';
import { bridgeContractScore, bridgeSeatReward } from '../src/modules/scoring.js';
import { terminalReward } from '../src/bots/reward.js';
import type {
  Card,
  Contract,
  HandScoreResult,
  HandState,
  SeatIndex,
  Strain,
} from '../src/core/types.js';

const SCALE = bridge.botHints.mctsRewardScale; // 6000
const SHIFT = bridge.botHints.negativeScoreShift; // 3000

/** Build a scoring-phase HandState for a contract + tricks, dual-writing the
 *  per-board points the way the real scoring stage does. */
function scoringStateFor(contract: Contract, declarerTricks: number, vul: boolean): HandState {
  const base = dealHand(bridge, makeMatch(bridge), mulberry32(1));
  const { side, defenders } = bridgeContractScore(contract, declarerTricks, vul);
  const scores: [number, number, number, number] = [0, 0, 0, 0];
  for (const s of [0, 1, 2, 3] as SeatIndex[]) {
    scores[s] = s === contract.declarer || s === contract.dummy ? side : defenders;
  }
  const result: HandScoreResult = {
    handScores: scores,
    raw: scores,
    floored: [false, false, false, false],
    breakdown: [{}, {}, {}, {}],
  };
  // bridgeSeatReward recomputes the raw swing from the won-card counts, so give
  // the declaring side `declarerTricks` tricks and a defender the rest (13).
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
    phase: { kind: 'scoring', result },
  };
}

const contract = (
  level: Contract['level'],
  strain: Strain,
  doubling: Contract['doubling'],
): Contract => ({ level, strain, doubling, declarer: 0 as SeatIndex, dummy: 2 as SeatIndex });

describe('bridge reward: signed swing + UCB1 clamp', () => {
  it('the raw per-side swing reaches -7600 for a redoubled vulnerable contract set 13', () => {
    const s = scoringStateFor(contract(7, 'notrump', 'redoubled'), 0, true);
    // 7NT XX vul set 13: doubled-vul ladder 200 + 300×12 = 3800, redoubled ×2 = 7600.
    expect(bridgeSeatReward(s, 0)).toBe(-7600); // declarer's side
    expect(bridgeSeatReward(s, 1)).toBe(7600); // defenders
  });

  it('terminalReward clamps the doubled-catastrophe tail into [0, scale]', () => {
    const s = scoringStateFor(contract(7, 'notrump', 'redoubled'), 0, true);
    // -7600 + 3000 = -4600 → clamped up to 0; +7600 + 3000 = 10600 → clamped to scale.
    expect(terminalReward(bridge, s, 0)).toBe(0);
    expect(terminalReward(bridge, s, 2)).toBe(0); // dummy shares the declaring side
    expect(terminalReward(bridge, s, 1)).toBe(SCALE);
    expect(terminalReward(bridge, s, 3)).toBe(SCALE);
  });

  it('leaves the common case unclamped: an undoubled made game shifts but does not saturate', () => {
    const s = scoringStateFor(contract(4, 'spades', 'none'), 10, false); // 4S= making exactly
    const swing = bridgeSeatReward(s, 0); // 30×4 + 300 game = 420
    expect(swing).toBe(420);
    expect(terminalReward(bridge, s, 0)).toBe(420 + SHIFT); // 3420 — untouched by the clamp
    expect(terminalReward(bridge, s, 1)).toBe(-420 + SHIFT); // 2580 — defenders' negation, shifted
  });

  it('invariant: terminalReward ∈ [0, scale] for every contract/outcome/vulnerability/seat', () => {
    const strains: Strain[] = ['clubs', 'diamonds', 'hearts', 'spades', 'notrump'];
    const doublings: Contract['doubling'][] = ['none', 'doubled', 'redoubled'];
    for (let level = 1 as Contract['level']; level <= 7; level = (level + 1) as Contract['level']) {
      for (const strain of strains) {
        for (const doubling of doublings) {
          for (const vul of [false, true]) {
            for (let tricks = 0; tricks <= 13; tricks++) {
              const s = scoringStateFor(contract(level, strain, doubling), tricks, vul);
              for (const seat of [0, 1, 2, 3] as SeatIndex[]) {
                const r = terminalReward(bridge, s, seat);
                expect(r).toBeGreaterThanOrEqual(0);
                expect(r).toBeLessThanOrEqual(SCALE);
              }
            }
          }
        }
      }
    }
  });
});
