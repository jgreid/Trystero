// Composable scoring pipeline.
//
// Each game's scoring is a sequence of `ScoringStage`s. Stages run in order
// and combine into the final HandScoreResult. The pipeline runs over the
// `HandState` at hand-end, when the phase is `scoring`.
//
// Stages:
//   - secondPlaceSuitPoints  (Sloppy Seconds)
//   - trickCount             (Whist)
//   - ohHellBidPayoff        (Oh Hell)
//   - wizardBidPayoff        (Wizard)
//   - heartsPoints           (Hearts — handles shoot-the-moon)
//   - minimumFloor           (Sloppy Seconds floor)

import type {
  BidsState,
  Card,
  HandScoreResult,
  HandState,
  SeatIndex,
} from '../core/types.js';
import { cardPoints, STANDARD_SUITS } from '../core/types.js';

export interface ScoringAccumulator {
  /** Running per-seat scores (mutable within a single pipeline run). */
  scores: number[];
  /** Pre-floor raw scores, for UI breakdown. */
  raw: number[];
  /** Which seats had their score adjusted by a floor. */
  floored: boolean[];
  /** Per-seat breakdown blobs — stages may append keys. */
  breakdown: Record<string, unknown>[];
  /** Hearts: if a moon was shot, which seat. */
  shotTheMoon?: SeatIndex;
}

const bump = (arr: number[], i: number, val: number): void => {
  arr[i] = (arr[i] ?? 0) + val;
};

export type ScoringStage = (acc: ScoringAccumulator, state: HandState) => void;

export type ScoringPipeline = (state: HandState) => HandScoreResult;

const tricksWon = (wonCards: readonly Card[]): number => Math.floor(wonCards.length / 4);

const pointsInSuit = (wonCards: readonly Card[], suit: string): number =>
  wonCards.filter((c) => c.suit === suit).reduce((s, c) => s + cardPoints(c.rank), 0);

// ─── Stages ─────────────────────────────────────────────────────────────────

/** Sloppy Seconds: each suit's per-seat points; only the second-highest count credits. */
export const secondPlaceSuitPoints: ScoringStage = (acc, state) => {
  for (const suit of STANDARD_SUITS) {
    const perSeat = state.wonCards.map((wc, i) => ({ seat: i as SeatIndex, score: pointsInSuit(wc, suit) }));
    const unique = [...new Set(perSeat.map((s) => s.score))].sort((a, b) => b - a);
    const second = unique[1];
    if (second === undefined) continue;
    for (const { seat, score } of perSeat) {
      if (score === second) {
        bump(acc.scores, seat, score);
        bump(acc.raw, seat, score);
        const bd = acc.breakdown[seat] ?? {};
        bd[suit] = score;
        acc.breakdown[seat] = bd;
      }
    }
  }
};

/** Whist: one point per trick. */
export const trickCount: ScoringStage = (acc, state) => {
  state.wonCards.forEach((wc, i) => {
    const t = tricksWon(wc);
    bump(acc.scores, i, t);
    bump(acc.raw, i, t);
  });
};

const readBids = (bids: BidsState): readonly number[] =>
  bids.map((b) => (b === null ? 0 : b));

/** Oh Hell: hit exactly = bid × 10 + 10; miss = 0. */
export const ohHellBidPayoff: ScoringStage = (acc, state) => {
  const bids = readBids(state.bids);
  state.wonCards.forEach((wc, i) => {
    const took = tricksWon(wc);
    const bid = bids[i] ?? 0;
    const score = took === bid ? bid * 10 + 10 : 0;
    bump(acc.scores, i, score);
    bump(acc.raw, i, score);
    acc.breakdown[i] = { ...acc.breakdown[i], bid, tricks: took };
  });
};

/** Wizard: hit = 20 + 10 × bid; miss = −10 × |took − bid| (no zero floor). */
export const wizardBidPayoff: ScoringStage = (acc, state) => {
  const bids = readBids(state.bids);
  state.wonCards.forEach((wc, i) => {
    const took = tricksWon(wc);
    const bid = bids[i] ?? 0;
    const score = took === bid ? 20 + 10 * bid : -10 * Math.abs(took - bid);
    bump(acc.scores, i, score);
    bump(acc.raw, i, score);
    acc.breakdown[i] = { ...acc.breakdown[i], bid, tricks: took };
  });
};

/** Hearts: 1 point per heart, 13 for Q♠; shooting the moon flips scores. */
export const heartsPoints: ScoringStage = (acc, state) => {
  const pts = state.wonCards.map((wc) => {
    let s = 0;
    for (const c of wc) {
      if (c.suit === 'hearts') s += 1;
      else if (c.suit === 'spades' && c.rank === 12) s += 13;
    }
    return s;
  });

  const shooter = pts.findIndex((p) => p === 26);
  if (shooter >= 0) {
    pts.forEach((_, i) => {
      const adjusted = i === shooter ? 0 : 26;
      bump(acc.scores, i, adjusted);
      bump(acc.raw, i, pts[i] ?? 0);
      acc.breakdown[i] = {
        ...acc.breakdown[i],
        hearts: state.wonCards[i]?.filter((c) => c.suit === 'hearts').length ?? 0,
        queen: state.wonCards[i]?.some((c) => c.suit === 'spades' && c.rank === 12) ?? false,
        points: pts[i] ?? 0,
        shotTheMoon: i === shooter,
      };
    });
    acc.shotTheMoon = shooter as SeatIndex;
    return;
  }
  pts.forEach((p, i) => {
    bump(acc.scores, i, p);
    bump(acc.raw, i, p);
    acc.breakdown[i] = {
      ...acc.breakdown[i],
      hearts: state.wonCards[i]?.filter((c) => c.suit === 'hearts').length ?? 0,
      queen: state.wonCards[i]?.some((c) => c.suit === 'spades' && c.rank === 12) ?? false,
      points: p,
    };
  });
};

/** SS: any positive-but-tiny hand score gets bumped to `floor`. */
export const minimumFloor = (floor: number): ScoringStage =>
  (acc) => {
    acc.scores = acc.scores.map((s, i) => {
      if (s > 0 && s < floor) {
        acc.floored[i] = true;
        return floor;
      }
      return s;
    });
  };

// ─── Pipeline factory ───────────────────────────────────────────────────────

export function composeScoring(stages: readonly ScoringStage[]): ScoringPipeline {
  return (state: HandState): HandScoreResult => {
    const acc: ScoringAccumulator = {
      scores: [0, 0, 0, 0],
      raw: [0, 0, 0, 0],
      floored: [false, false, false, false],
      breakdown: [{}, {}, {}, {}],
    };
    for (const stage of stages) stage(acc, state);
    return {
      handScores: acc.scores,
      raw: acc.raw,
      floored: acc.floored,
      breakdown: acc.breakdown,
      ...(acc.shotTheMoon !== undefined ? { shotTheMoon: acc.shotTheMoon } : {}),
    };
  };
}
