// Five Hundred's trick model, fitted by bench/five-hundred-calibrate.ts
// (2,000 deals × 4 declarers × 5 strains, Tactician play, 2026-12-05): the
// side's tricks ≈ intercept + declarer · features(declarer's hand) +
// partner · features(partner's hand), features from
// bots/fiveHundredBidder.ts `handFeatures`. `sd` is the residual spread with
// both hands known; `partnerSd` with partner's hand unknown (the declarer
// alone, the same fit on the declarer's features). Re-run the bench after a change to the features, the card play or
// the rules, and paste its output here.

import type { Strain } from '../core/types.js';

export interface TrickModel {
  readonly intercept: number;
  readonly declarer: readonly number[];
  readonly partner: readonly number[];
  /** Residual spread, both hands known. */
  readonly sd: number;
  /** Spread with partner's hand unknown. */
  readonly partnerSd: number;
  /** The average features, for an unknown hand. */
  readonly meanFeatures: readonly number[];
}

// Suits: trumps, joker, right bower, left bower, A, K, Q of trumps, side aces, side kings, voids, singletons.
const SUIT_MODEL: TrickModel = {
  intercept: 1.27,
  declarer: [0.379, 0.829, 0.669, 0.468, 0.345, 0.205, 0.167, 0.322, 0.147, 0.197, 0.111],
  partner: [0.289, 0.943, 0.75, 0.534, 0.386, 0.248, 0.179, 0.355, 0.196, 0.473, 0.151],
  sd: 1.104,
  partnerSd: 1.393,
  meanFeatures: [2.906, 0.23, 0.233, 0.233, 0.233, 0.232, 0.233, 0.699, 0.697, 0.14, 0.589],
};

// No-trumps: joker, aces, kings, queens, cards past the fourth, voids, unstopped suits.
const NOTRUMP_MODEL: TrickModel = {
  intercept: 1.046,
  declarer: [1.33, 1.049, 0.662, 0.357, -0.002, 0.092, 0.092],
  partner: [1.25, 0.951, 0.575, 0.316, -0.125, 0.171, -0.034],
  sd: 1.47,
  partnerSd: 1.746,
  meanFeatures: [0.23, 0.932, 0.93, 0.93, 0.222, 0.162, 2.089],
};

export const modelFor = (strain: Strain): TrickModel => (strain === 'notrump' ? NOTRUMP_MODEL : SUIT_MODEL);

export const dot = (w: readonly number[], x: readonly number[]): number => w.reduce((s, wi, i) => s + wi * (x[i] ?? 0), 0);
