// The Bot Arena: is a candidate bot better than the baseline, or not?
//
// Duplicate format. Every deal is played twice per seat: once with the
// candidate in that seat against three baseline bots, once with the baseline
// itself in that seat (the control). Same deal, same seat, same opponents, same
// RNG seeds — the only difference is the one bot. The per-(deal, seat) paired
// difference cancels the luck of the cards, which is most of the variance in a
// trick-taking hand, so a real edge shows up in hundreds of deals rather than
// tens of thousands.
//
// The arena plays in batches and stops as soon as the 99.7 % interval (3 SE —
// stricter than 95 % because looking after every batch is optional stopping)
// excludes zero, or at the deal cap. The verdict is keep / revert / no
// detectable difference, with the effect size and its interval, so a bot PR can
// carry its own evidence.
//
// Partnership games seat the candidate as a pair (seats s and s+2). Pure and
// seeded: a run is a function of (def, bots, options).

import { dealHand, makeMatch, matchHands } from '../core/engine.js';
import type { GameDef, HandState, MatchState, SeatIndex } from '../core/types.js';
import { chairCount, fillSeats, playingSeats } from '../core/types.js';
import { mulberry32 } from '../modules/prng.js';
import type { BotStrategy } from '../bots/types.js';
import { playOut, standardRngPool } from './runner.js';
import { estimate, handCredit, type Estimate } from './lab.js';

/** Every chair at the game's table (four, or five or six at a wider one). */
const chairsOf = (def: GameDef): readonly SeatIndex[] => fillSeats(chairCount(def), (s) => s);

export interface ArenaOptions {
  /** Deals per batch (default 25). */
  readonly batch?: number;
  /** Never decide before this many deals (default 50). */
  readonly minDeals?: number;
  /** Stop here if no verdict (default 1000). */
  readonly maxDeals?: number;
  /** Standard errors the interval must clear zero by (default 3). */
  readonly z?: number;
  /** Base seed (default 1). */
  readonly seed?: number;
  /** Called after each batch (progress). */
  readonly onBatch?: (deals: number, score: Estimate) => void;
}

export type Verdict = 'keep' | 'revert' | 'no-difference';

export interface ArenaReport {
  readonly schema: 'trystero-arena/1';
  readonly game: string;
  readonly candidate: string;
  readonly baseline: string;
  readonly deals: number;
  /** Seatings per deal: 4, or 2 for a partnership game. */
  readonly seatingsPerDeal: number;
  /**
   * Candidate minus baseline, per (deal, seating): the seat's (or pair's)
   * hand score relative to the opponents' average, oriented so higher is
   * better (negated for low-score games), divided by the game's reward scale.
   * Positive = the candidate does better in the same chair with the same cards.
   */
  readonly score: Estimate;
  /** Candidate minus baseline hand-win credit, same pairing. */
  readonly winShare: Estimate;
  readonly verdict: Verdict;
  readonly z: number;
  readonly wallMs: number;
}

/** A seat's (or its partnership's) hand score relative to the opponents' average, higher = better, in reward-scale units. */
export function relativeScore(def: GameDef, state: HandState, seat: SeatIndex): number {
  if (state.phase.kind !== 'scoring') throw new Error('relativeScore: hand is not scored');
  const raw = state.phase.result.handScores;
  const scores = def.botHints.seatReward ? chairsOf(def).map((s) => def.botHints.seatReward!(state, s)) : [...raw];
  const mine = scores[seat]!;
  const opponents = def.partnerships
    ? chairsOf(def).filter((s) => s !== seat && s !== ((seat + 2) % 4))
    : playingSeats(def).filter((s) => s !== seat);
  const theirs = opponents.reduce<number>((a, s) => a + scores[s]!, 0) / opponents.length;
  const diff = def.lowScoreWins ? theirs - mine : mine - theirs;
  return diff / Math.max(1, def.botHints.mctsRewardScale);
}

/**
 * Prior match for deal `d`: cycles the hand number over 112 (= lcm of 4, 7, 16) and the dealer over the
 * playing seats. A match that is a fixed series of hands cycles over that series instead: past its last
 * hand a series of changing sizes deals its last size for ever, so Maxwell's Demon was measured on the
 * fifteen-card round with no trump in 97 deals of 112, and read the Tactician as worse than the Novice
 * where whole matches had it ahead (lab/bot-experiments.md, 2026-12-17).
 */
const priorFor = (def: GameDef, d: number): MatchState => ({
  ...makeMatch(def),
  handNumber: def.matchLength === 'hands' ? d % matchHands(def, def.defaultTargetScore) : d % 112,
  dealer: playingSeats(def)[d % playingSeats(def).length]!,
});

export function runArena(
  def: GameDef,
  candidate: BotStrategy,
  baseline: BotStrategy,
  options: ArenaOptions = {},
): ArenaReport {
  const t0 = Date.now();
  const batch = options.batch ?? 25;
  const minDeals = options.minDeals ?? 50;
  const maxDeals = options.maxDeals ?? 1000;
  const z = options.z ?? 3;
  const seed = options.seed ?? 1;
  const seatings: readonly (readonly SeatIndex[])[] = def.partnerships
    ? [
        [0, 2],
        [1, 3],
      ]
    : playingSeats(def).map((s) => [s]);

  const scoreDiffs: number[] = [];
  const winDiffs: number[] = [];
  let deals = 0;
  let verdict: Verdict = 'no-difference';

  while (deals < maxDeals) {
    for (let i = 0; i < batch && deals < maxDeals; i++, deals++) {
      const dealSeed = seed * 2_147_483 + deals * 1009;
      const deal = dealHand(def, priorFor(def, deals), mulberry32(dealSeed));
      for (const seats of seatings) {
        const hero = seats[0]!;
        const withCandidate = chairsOf(def).map((s) => (seats.includes(s) ? candidate : baseline));
        const control = chairsOf(def).map(() => baseline);
        // The same RNG pool seed for both tables: the opponents see the same
        // streams, so where the candidate plays as the baseline would, the
        // whole hand replays identically and the difference is exactly zero.
        const a = playOut(def, withCandidate, deal, standardRngPool(dealSeed + 7));
        const b = playOut(def, control, deal, standardRngPool(dealSeed + 7));
        scoreDiffs.push(relativeScore(def, a, hero) - relativeScore(def, b, hero));
        const ca = handCredit(def, a);
        const cb = handCredit(def, b);
        const credit = (c: readonly number[]) => seats.reduce<number>((acc, s) => acc + c[s]!, 0);
        winDiffs.push(credit(ca) - credit(cb));
      }
    }
    const e = estimate(scoreDiffs);
    options.onBatch?.(deals, e);
    if (deals >= minDeals && e.se > 0 && Math.abs(e.mean) > z * e.se) {
      verdict = e.mean > 0 ? 'keep' : 'revert';
      break;
    }
    if (deals >= minDeals && e.se === 0 && e.mean !== 0) {
      verdict = e.mean > 0 ? 'keep' : 'revert';
      break;
    }
  }

  return {
    schema: 'trystero-arena/1',
    game: def.id,
    candidate: candidate.id,
    baseline: baseline.id,
    deals,
    seatingsPerDeal: seatings.length,
    score: estimate(scoreDiffs),
    winShare: estimate(winDiffs),
    verdict,
    z,
    wallMs: Date.now() - t0,
  };
}

/** One line for a terminal or a log. */
export function renderArena(r: ArenaReport): string {
  const ci = (e: Estimate, k: number) => `${e.mean >= 0 ? '+' : ''}${e.mean.toFixed(4)} ± ${(k * e.se).toFixed(4)}`;
  const word =
    r.verdict === 'keep'
      ? `KEEP — ${r.candidate} is better`
      : r.verdict === 'revert'
        ? `REVERT — ${r.candidate} is worse`
        : 'NO DETECTABLE DIFFERENCE';
  return [
    `${r.game}: ${r.candidate} vs ${r.baseline} — ${word}`,
    `  relative score (reward-scale units, candidate − baseline): ${ci(r.score, r.z)} (${r.z} SE)`,
    `  hand-win credit (candidate − baseline): ${ci(r.winShare, 1.96)} (95%)`,
    `  ${r.deals} deals × ${r.seatingsPerDeal} seatings, ${(r.wallMs / 1000).toFixed(1)} s`,
  ].join('\n');
}
