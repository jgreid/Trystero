// Empirical-ladder benchmark and the weekly bench gate.
//
// Runs the documented Stage 1 match-ups at a configurable N (hands) and prints
// a table comparing observed win-share against the targets from
// the Stage 1 artifact's PROJECT.md §9. Matches the Stage 1 artifact's methodology: per-HAND win share
// over independent hands (NOT per-match — match wins compound per-hand edges
// massively).
//
// Two modes:
//
//   LEGACY (no --seeds): one fixed seed (17), the artifact-target table below.
//   `--strict` exits 1 when |observed − (target + knownDeltaPct)| > 8pp on
//   any row. This is the advisory PR job's output (`npm run bench -- 100`);
//   it is a determinism/sanity check, not a statistical test.
//
//   GATE (--seeds=K or --seeds=a,b,c): N hands per seed per row, pooled over
//   the seeds, plus a Bridge row (Forecaster partnership vs Random
//   partnership, mean NET points per board). Each row reports the pooled
//   mean and its 95 % confidence interval — mean ± 1.96·s/√n, with s the
//   per-hand sample standard deviation over ALL pooled hands (for a 0/1
//   outcome that is the binomial standard error; the sample variance also
//   covers 1/k tie credit and Bridge's unbounded points). Hands are
//   independent (own deal seed each), so this is the honest SE; the
//   seed-to-seed spread (2 d.o.f. at three seeds) is shown per seed but not
//   used. Full rationale: bench/ladder-stats.ts. With `--strict` the run
//   exits 1 when, on any row, the recorded baseline lies outside that
//   interval by more than the row's tolerance. `--json <path>` writes the
//   machine-readable result (see `GateReport` below) for CI.
//
// WHAT THE GATE MEASURES: drift from the RECORDED baseline (GATE_BASELINES,
// measured on this code base, dated below). It does NOT measure strength
// relative to the Stage 1 artifact — that is what the legacy table's
// target and `knownDeltaPct` columns show, and several rows sit 10-30pp from
// their artifact target by documented design (STAGE2_PLAN.md). A green gate
// means "plays the same as on the baseline date", nothing more; a deliberate
// strength change must re-measure and re-record the baselines.
//
// Usage:
//   tsx bench/empirical-ladder.ts                       # N=100 hands (default)
//   tsx bench/empirical-ladder.ts 500                   # N=500
//   tsx bench/empirical-ladder.ts 1000                  # the artifact's sample size
//   tsx bench/empirical-ladder.ts 500 --strict          # legacy gate: fail on drift > 8pp
//   tsx bench/empirical-ladder.ts 500 --strategist=full # full adaptive 200/350/500 budget
//
//   # The weekly CI gate (N=500 per seed × 3 seeds, CI-based, JSON result):
//   tsx bench/empirical-ladder.ts 500 --seeds=3 --strict --strategist=full --json bench-gate.json
//
// Gate-mode flags:
//   --seeds=K        the first K of DEFAULT_GATE_SEEDS (17, 10000017, …)
//   --seeds=a,b,c    explicit base seeds (must not overlap: see overlappingSeeds)
//   --strict         exit 1 when any row fails its gate (exit 2 on bad usage)
//   --json <path>    also write the GateReport JSON (`--json=<path>` works too)
//   --jobs=K         worker processes (default: available CPUs; 1 = in-process).
//                    Results are identical for every K — each (row, seed) job
//                    is a pure function of its seed.
//   --only=<text>    run only rows whose id contains <text> (local iteration;
//                    the report then covers just those rows)
// Bots decide synchronously here: install every game's bot kit up front.
import '../src/bots/allBotKits.js';
import {
  forecasterBot,
  randomBot,
  saboteurBot,
  tacticianBot,
  makeStrategistBot,
} from '../src/bots/index.js';
import type { BotStrategy } from '../src/bots/index.js';
import {
  hearts,
  ohHell,
  sloppySeconds,
  cutthroatWhist,
  spades,
  wizard,
  diminishingWhist,
  euchre,
  knockoutWhist,
  ninetyNine,
  fiveHundred,
  blackMaria,
  romanianWhist,
  contractWhist,
  pitch,
  bidWhist,
  pinochle,
  rook,
  skat,
} from '../src/games/index.js';
import type { GameDef, HandState, SeatIndex } from '../src/core/types.js';
import { playingSeats } from '../src/core/types.js';
import { makeMatch } from '../src/core/engine.js';
import { playHand as runHand, standardRngPool } from '../src/sim/runner.js';
import { bridge } from '../src/games/bridge.js';
import { mulberry32 } from '../src/modules/prng.js';
import { fork } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { gateDecision, overlappingSeeds, summarize, Z95 } from './ladder-stats.js';

// ─── Engine driver ──────────────────────────────────────────────────────────

// The loop itself lives in src/sim/runner.ts (the one headless game loop).
// Its `standardRngPool` gives each (stream, seat) a PRNG that ADVANCES across
// the hand — seeded seed + {bid 0, pass 100, play 1000} + seat, exactly this
// file's old pool, so every recorded baseline reproduces bit for bit. (A PRNG
// rebuilt per call returned the same first value every move, which turned
// Random into a deterministic function of (seed, seat, legalLen) and biased
// the SS Tactician baseline by ~8pp.)

function playHand(
  def: GameDef,
  bots: readonly BotStrategy[],
  seed: number,
  dealer: SeatIndex,
  passOffset: 0 | 1 | 2,
  priorHandNumber: number = passOffset + 4,
) {
  // Per-HAND sampling, not match play: the Stage 1 artifact's batched simulator randomizes
  // both the dealer and (for Hearts) the pass direction per hand. dealHand
  // rotates the dealer and bumps the hand number, so we synthesize the match
  // BEFORE the hand: dealer − 1, and a prior hand number. Hearts maps
  // handNumber → {left, right, across, none} on a (n-1)%4 cycle, so
  // passOffset ∈ {0, 1, 2} (prior 4, 5, 6 → hands 5, 6, 7) yields {left,
  // right, across}, matching the Stage 1 artifact's directions[Math.floor(rng * 3)].
  const match = {
    ...makeMatch(def),
    handNumber: priorHandNumber,
    dealer: ((dealer - 1 + 4) % 4) as SeatIndex,
  };
  return runHand(def, bots, match, seed, standardRngPool(seed));
}

/**
 * Per-hand winners as seats at the best score. Returns `[]` when no seat is
 * a valid winner (e.g. Oh Hell all-zero — everyone missed bid; SS no-second-
 * place, etc.). Ties at the best score are ALL returned: callers compute
 * partial credit (1/N) per the artifact PROJECT.md §9 reporting convention.
 * (the Stage 1 artifact's PROJECT.md numbers — Hearts ~59% Tactician, Whist ~37%, etc. —
 * empirically match the 1/N-on-ties measure, not the strict-only measure.)
 */
function winnersOf(def: GameDef, state: HandState): SeatIndex[] {
  if (state.phase.kind !== 'scoring') throw new Error('winnersOf: not in scoring');
  const scores = state.phase.result.handScores;
  if (def.lowScoreWins) {
    // Only the seats that play: a three-player table's empty chair sits on 0.
    const seats = playingSeats(def);
    const lo = Math.min(...seats.map((i) => scores[i]));
    return seats.filter((i) => scores[i] === lo);
  }
  const hi = Math.max(...scores);
  // Wizard (negativeScoreShift !== 0) lets a negative max stand as a real
  // winner. Other games require maxScore > 0 (an all-zero hand has no
  // meaningful winner — SS no-second-place, Oh Hell when everyone whiffed).
  const allowNeg = (def.botHints.negativeScoreShift ?? 0) !== 0;
  if (!allowNeg && hi <= 0) return [];
  return [0, 1, 2, 3].filter((i) => scores[i as SeatIndex] === hi) as SeatIndex[];
}

/**
 * Per-hand credit for seat 0 over `hands` independent hands: 1 for an
 * outright win, 1/k for a k-way tie at the best score, 0 otherwise (and 0 for
 * a hand with no valid winner). The mean is the row's win share.
 */
function shareSamples(
  def: GameDef,
  seatZero: BotStrategy,
  others: BotStrategy,
  hands: number,
  seed: number,
  partner: BotStrategy = others,
  handCycle?: number,
): number[] {
  const bots: readonly BotStrategy[] = [seatZero, others, partner, others];
  // Games whose deal varies with the hand number (Diminishing Whist's 7→1
  // cycle) draw it uniformly over the cycle from their own stream; every
  // other row keeps the passOffset-derived hand number, bit for bit.
  const cycleRng = handCycle === undefined ? null : mulberry32(seed ^ 0xc1c1e);
  // PRNG for dealer + pass-direction rotation. Deterministic per (def, seed)
  // so runs reproduce.
  const dealerRng = mulberry32(seed ^ 0xa11ce);
  const passRng = mulberry32(seed ^ 0xb0b1e);
  // A three-player game (`seatCount: 3`, Ninety-Nine) draws the dealer from
  // the three playing seats: dealHand skips the empty chair, so drawing from
  // four would hand seat 0 the deal half the time.
  const dealerSeats = def.seatCount === 3 ? 3 : 4;
  const credits: number[] = [];
  for (let i = 0; i < hands; i++) {
    const dealer = dealerRng.nextInt(dealerSeats) as SeatIndex;
    const passOffset = passRng.nextInt(3) as 0 | 1 | 2;
    const state = cycleRng
      ? playHand(def, bots, seed + i * 1009, dealer, passOffset, cycleRng.nextInt(handCycle!))
      : playHand(def, bots, seed + i * 1009, dealer, passOffset);
    const winners = winnersOf(def, state);
    // A partnership game scores both partners alike, so seat 0's team winning
    // is a 2-way "tie": credit it in full, and a hand both teams tie by half.
    // Every other game keeps the 1/k-on-ties convention, bit for bit.
    const credit = !winners.includes(0 as SeatIndex)
      ? 0
      : def.partnerships
        ? winners.includes(1 as SeatIndex) ? 0.5 : 1
        : 1 / winners.length;
    credits.push(credit);
  }
  return credits;
}

function winShare(
  def: GameDef,
  seatZero: BotStrategy,
  others: BotStrategy,
  hands: number,
  seed: number,
  partner: BotStrategy = others,
  handCycle?: number,
): number {
  // Summed in hand order exactly as before the samples refactor (adding the
  // 0 credits is exact), so legacy output is bit-for-bit unchanged.
  let credit = 0;
  for (const c of shareSamples(def, seatZero, others, hands, seed, partner, handCycle)) credit += c;
  return credit / hands;
}

/**
 * Bridge: `ns` partnership on seats 0/2, `ew` on seats 1/3, `boards`
 * independent boards. Returns each board's NET points for N/S (N/S score −
 * E/W score; bridgeScoring pays exactly one side per board, so this is the
 * swing, and a passed-out board is 0). Board numbers cycle 1..16 so the
 * vulnerability schedule is sampled evenly; the dealer is drawn per board.
 */
function bridgeNetSamples(ns: BotStrategy, ew: BotStrategy, boards: number, seed: number): number[] {
  const bots: readonly BotStrategy[] = [ns, ew, ns, ew];
  const dealerRng = mulberry32(seed ^ 0xa11ce);
  const out: number[] = [];
  for (let i = 0; i < boards; i++) {
    const dealer = dealerRng.nextInt(4) as SeatIndex;
    const handSeed = seed + i * 1009;
    // dealHand bumps handNumber and rotates the dealer by one (see playHand).
    const match = { ...makeMatch(bridge), handNumber: i % 16, dealer: ((dealer - 1 + 4) % 4) as SeatIndex };
    const state = runHand(bridge, bots, match, handSeed, standardRngPool(handSeed));
    if (state.phase.kind !== 'scoring') throw new Error('bridgeNetSamples: board did not terminate');
    const hs = state.phase.result.handScores;
    out.push(hs[0] - hs[1]);
  }
  return out;
}

// ─── Benchmark rows ─────────────────────────────────────────────────────────
//
// Targets are from the Stage 1 artifact's PROJECT.md §9 ("Empirical baselines"). Each row
// is (game, seat-0 bot, opponent bot, target win share %).
//
// `knownDeltaPct` documents an accepted current-baseline deviation from the
// historical target — see STAGE2_PLAN.md "What's left after the four
// buckets". `--strict` checks |observed − (target + knownDelta)| against
// `tolerancePct` (default 8pp, generous because CI typically runs N=100
// where 1-sigma variance is already ~5pp at p=0.5). The display "Delta"
// column still reports observed − target so historical drift stays visible.

interface Row {
  readonly id: string;
  readonly def: GameDef;
  readonly seatZero: BotStrategy;
  /** Partnership games: seat 2's bot (seat 0's partner); defaults to `others`. */
  readonly partner?: BotStrategy;
  readonly others: BotStrategy;
  readonly targetPct: number; // documented artifact number
  readonly knownDeltaPct?: number; // accepted current-baseline offset (STAGE2_PLAN bucket findings)
  readonly tolerancePct?: number; // override default ±8pp tolerance
  /** Deal hand numbers uniformly over 1..handCycle (variable-hand-size games). */
  readonly handCycle?: number;
}

// Strategist iteration budget for the benchmark.
//
// Default: iter=80 (fast, gives directional Strategist numbers in seconds).
// Full:    the Stage 1 artifact's adaptive 200/350/500-by-cards-left, invoked via the
//          `--strategist=full` argument. Closer to the Stage 1 artifact's reported numbers
//          but the Strategist rows dominate runtime at this budget (~6×
//          slower than iter=80).
//
// Trigger: `npm run bench -- 500 --strategist=full`
const fullStrategistBudget = process.argv.includes('--strategist=full');
const benchStrategist = fullStrategistBudget
  ? makeStrategistBot()
  : makeStrategistBot({ iterations: 80 });

// The Spades row's target is its own 2026-09-30 baseline (see GATE_BASELINES):
// the Stage 1 artifact published no Spades number, so there is no prior target
// to drift from, only the recorded one.
const SPADES_TARGET_PCT = 94.9;
// Diminishing Whist and Euchre rows (2026-12-04): like Spades, no Stage 1
// number exists, so each target is the row's own recorded baseline.
const DIMWHIST_TACT_TARGET_PCT = 33.9;
const DIMWHIST_FCST_TARGET_PCT = 25.9;
const EUCHRE_TACT_TARGET_PCT = 68.1;
const EUCHRE_FCST_TARGET_PCT = 46.9;
// Knockout Whist, Ninety-Nine and Five Hundred rows (2026-12-05): likewise.
const KNOCKOUT_TACT_TARGET_PCT = 31.6;
const KNOCKOUT_FCST_TARGET_PCT = 24.4;
const NINETYNINE_TACT_TARGET_PCT = 46.6;
const NINETYNINE_FCST_TARGET_PCT = 51.9;
const FIVEHUNDRED_TACT_TARGET_PCT = 99.5;
const FIVEHUNDRED_FCST_TARGET_PCT = 64.2;
// Black Maria rows (2026-12-07): likewise. Three-handed, so the fair share is 33.3 %.
const BLACKMARIA_TACT_TARGET_PCT = 85.4;
const BLACKMARIA_FCST_TARGET_PCT = 34.5;
// Romanian Whist and Contract Whist rows (2026-12-07): likewise. Both draw the
// hand number over the whole series (24 and 13 hands).
const ROMANIAN_TACT_TARGET_PCT = 41.8;
const ROMANIAN_FCST_TARGET_PCT = 34.7;
const CONTRACT_TACT_TARGET_PCT = 44.2;
const CONTRACT_FCST_TARGET_PCT = 37.6;
// Pitch rows (2026-12-07): likewise. A pair's fair share is 50 %.
const PITCH_TACT_TARGET_PCT = 88.7;
const PITCH_FCST_TARGET_PCT = 56.0;
// Bid Whist rows (2026-12-07): likewise. A pair's fair share is 50 %.
const BIDWHIST_TACT_TARGET_PCT = 92.7;
const BIDWHIST_FCST_TARGET_PCT = 59.1;
// Pinochle rows (2026-12-09): likewise. A pair's fair share is 50 %.
const PINOCHLE_TACT_TARGET_PCT = 88.5;
const PINOCHLE_FCST_TARGET_PCT = 50.5;
// Rook rows (2026-12-14): likewise. A pair's fair share is 50 %.
const ROOK_TACT_TARGET_PCT = 83.3;
const ROOK_FCST_TARGET_PCT = 62.5;
// Skat rows (2026-12-14): likewise. Three-handed, so the fair share is 33.3 %.
const SKAT_TACT_TARGET_PCT = 55.1;
const SKAT_FCST_TARGET_PCT = 34.0;

const rows: readonly Row[] = [
  // Tactician vs 3×Random
  { id: 'SS:     Tactician  vs Random   ', def: sloppySeconds, seatZero: tacticianBot,   others: randomBot,    targetPct: 37, knownDeltaPct: +4 },
  // The four "Whist:" rows measure Cutthroat Whist, the every-player game that was
  // "Whist" until 2026-12-07 (classic Whist is a partnership game now); the row
  // ids and their baselines are unchanged.
  { id: 'Whist:  Tactician  vs Random   ', def: cutthroatWhist, seatZero: tacticianBot,   others: randomBot,    targetPct: 37 },
  // Oh Hell and Wizard are series of hands of changing size since 2026-12-07
  // (10 → 1 → 10, and 1 → 15): their rows draw the hand number over the series.
  { id: 'OhHell: Tactician  vs Random   ', def: ohHell,        seatZero: tacticianBot,   others: randomBot,    targetPct: 32, knownDeltaPct: -10, handCycle: 19 },
  { id: 'Hearts: Tactician  vs Random   ', def: hearts,        seatZero: tacticianBot,   others: randomBot,    targetPct: 59 },
  { id: 'Wizard: Tactician  vs Random   ', def: wizard,        seatZero: tacticianBot,   others: randomBot,    targetPct: 36, knownDeltaPct: +11, handCycle: 15 },
  // Spades (ROADMAP 5): a Tactician pair (seats 0 and 2) vs a Random pair,
  // per-hand team win share. The Stage 1 artifact published no target, so
  // `targetPct` is the 2026-09-30 baseline itself (GATE_BASELINES below).
  { id: 'Spades: Tactician  vs Random   ', def: spades,        seatZero: tacticianBot,   partner: tacticianBot, others: randomBot, targetPct: SPADES_TARGET_PCT },
  // Diminishing Whist (row id avoids "Whist:" so `--only=Whist` stays the classic game).
  { id: 'Diminishing: Tactician vs Random', def: diminishingWhist, seatZero: tacticianBot, others: randomBot, targetPct: DIMWHIST_TACT_TARGET_PCT, handCycle: 7 },
  // Euchre is a partnership game: seat 0 and its partner (seat 2) vs seats 1 and 3.
  { id: 'Euchre: Tactician  vs Random   ', def: euchre,        seatZero: tacticianBot,   partner: tacticianBot, others: randomBot, targetPct: EUCHRE_TACT_TARGET_PCT },
  // Knockout Whist per hand: a fresh match's first-hand rules (turned trump,
  // nobody out) with the hand size drawn over its 7→1 cycle, as Diminishing.
  // The id avoids "Whist:" so `--only=Whist:` stays the classic game.
  { id: 'Knockout: Tactician  vs Random ', def: knockoutWhist,  seatZero: tacticianBot, others: randomBot, targetPct: KNOCKOUT_TACT_TARGET_PCT, handCycle: 7 },
  // Ninety-Nine seats three (seat 3 is the empty chair, dealt nothing).
  { id: 'NinetyNine: Tactician vs Random', def: ninetyNine,     seatZero: tacticianBot, others: randomBot, targetPct: NINETYNINE_TACT_TARGET_PCT },
  // Five Hundred is a partnership game, like Euchre. A Tactician pair beats a
  // Random pair on 99.5 % of hands, so this row is only a tripwire for a bot
  // that stops bidding or playing sensibly; the Forecaster row measures drift.
  { id: 'FiveHundred: Tactician vs Random', def: fiveHundred,   seatZero: tacticianBot, partner: tacticianBot, others: randomBot, targetPct: FIVEHUNDRED_TACT_TARGET_PCT },
  // Black Maria seats three, like Ninety-Nine; the lowest hand score wins the hand.
  { id: 'BlackMaria: Tactician vs Random', def: blackMaria,     seatZero: tacticianBot, others: randomBot, targetPct: BLACKMARIA_TACT_TARGET_PCT },
  // The ids avoid "Whist:" so `--only=Whist:` stays Cutthroat Whist.
  { id: 'Romanian: Tactician vs Random', def: romanianWhist, seatZero: tacticianBot, others: randomBot, targetPct: ROMANIAN_TACT_TARGET_PCT, handCycle: 24 },
  { id: 'Contract: Tactician vs Random', def: contractWhist, seatZero: tacticianBot, others: randomBot, targetPct: CONTRACT_TACT_TARGET_PCT, handCycle: 13 },
  { id: 'Pitch: Tactician vs Random', def: pitch,               seatZero: tacticianBot, partner: tacticianBot, others: randomBot, targetPct: PITCH_TACT_TARGET_PCT },
  { id: 'BidWhist: Tactician vs Random', def: bidWhist,         seatZero: tacticianBot, partner: tacticianBot, others: randomBot, targetPct: BIDWHIST_TACT_TARGET_PCT },
  { id: 'Pinochle: Tactician vs Random', def: pinochle,         seatZero: tacticianBot, partner: tacticianBot, others: randomBot, targetPct: PINOCHLE_TACT_TARGET_PCT },
  { id: 'Rook: Tactician vs Random', def: rook,                 seatZero: tacticianBot, partner: tacticianBot, others: randomBot, targetPct: ROOK_TACT_TARGET_PCT },
  { id: 'Skat: Tactician vs Random', def: skat,                 seatZero: tacticianBot, others: randomBot, targetPct: SKAT_TACT_TARGET_PCT },

  // Forecaster vs 3×Tactician — port-improvement-not-bug per STAGE2_PLAN bucket 2.
  // The four SS known deltas were re-set 2026-12-05 to the gate's pooled means
  // when the SS Tactician got its lookahead (a stronger opponent for every row).
  { id: 'SS:     Forecaster vs Tactician', def: sloppySeconds, seatZero: forecasterBot,  others: tacticianBot, targetPct: 17, knownDeltaPct: +16 },
  { id: 'Whist:  Forecaster vs Tactician', def: cutthroatWhist, seatZero: forecasterBot,  others: tacticianBot, targetPct: 8,  knownDeltaPct: +13 },
  { id: 'OhHell: Forecaster vs Tactician', def: ohHell,        seatZero: forecasterBot,  others: tacticianBot, targetPct: 26, knownDeltaPct: +17, handCycle: 19 },
  { id: 'Hearts: Forecaster vs Tactician', def: hearts,        seatZero: forecasterBot,  others: tacticianBot, targetPct: 24 },
  { id: 'Wizard: Forecaster vs Tactician', def: wizard,        seatZero: forecasterBot,  others: tacticianBot, targetPct: 33, knownDeltaPct: +14, handCycle: 15 },
  { id: 'Diminishing: Forecaster vs Tactician', def: diminishingWhist, seatZero: forecasterBot, others: tacticianBot, targetPct: DIMWHIST_FCST_TARGET_PCT, handCycle: 7 },
  { id: 'Euchre: Forecaster vs Tactician', def: euchre,        seatZero: forecasterBot,  partner: forecasterBot, others: tacticianBot, targetPct: EUCHRE_FCST_TARGET_PCT },
  { id: 'Knockout: Forecaster vs Tactician', def: knockoutWhist, seatZero: forecasterBot, others: tacticianBot, targetPct: KNOCKOUT_FCST_TARGET_PCT, handCycle: 7 },
  { id: 'NinetyNine: Forecaster vs Tactician', def: ninetyNine,  seatZero: forecasterBot, others: tacticianBot, targetPct: NINETYNINE_FCST_TARGET_PCT },
  { id: 'FiveHundred: Forecaster vs Tactician', def: fiveHundred, seatZero: forecasterBot, partner: forecasterBot, others: tacticianBot, targetPct: FIVEHUNDRED_FCST_TARGET_PCT },
  { id: 'BlackMaria: Forecaster vs Tactician', def: blackMaria,  seatZero: forecasterBot, others: tacticianBot, targetPct: BLACKMARIA_FCST_TARGET_PCT },
  { id: 'Romanian: Forecaster vs Tactician', def: romanianWhist, seatZero: forecasterBot, others: tacticianBot, targetPct: ROMANIAN_FCST_TARGET_PCT, handCycle: 24 },
  { id: 'Contract: Forecaster vs Tactician', def: contractWhist, seatZero: forecasterBot, others: tacticianBot, targetPct: CONTRACT_FCST_TARGET_PCT, handCycle: 13 },
  { id: 'Pitch: Forecaster vs Tactician', def: pitch,           seatZero: forecasterBot, partner: forecasterBot, others: tacticianBot, targetPct: PITCH_FCST_TARGET_PCT },
  { id: 'BidWhist: Forecaster vs Tactician', def: bidWhist,     seatZero: forecasterBot, partner: forecasterBot, others: tacticianBot, targetPct: BIDWHIST_FCST_TARGET_PCT },
  { id: 'Pinochle: Forecaster vs Tactician', def: pinochle,     seatZero: forecasterBot, partner: forecasterBot, others: tacticianBot, targetPct: PINOCHLE_FCST_TARGET_PCT },
  { id: 'Rook: Forecaster vs Tactician', def: rook,             seatZero: forecasterBot, partner: forecasterBot, others: tacticianBot, targetPct: ROOK_FCST_TARGET_PCT },
  { id: 'Skat: Forecaster vs Tactician', def: skat,             seatZero: forecasterBot, others: tacticianBot, targetPct: SKAT_FCST_TARGET_PCT },

  // Strategist vs 3×Tactician. The targets were measured at the Stage 1 artifact's full
  // adaptive budget, so they only gate meaningfully under `--strategist=full`
  // (which CI's weekly bench-gate passes). At the default iter=80 budget the
  // SS and OhHell rows land ~9pp under target on the fixed seed — directional
  // numbers, not a regression. `--strict` warns when run at the reduced budget.
  { id: 'SS:     Strategist vs Tactician', def: sloppySeconds, seatZero: benchStrategist, others: tacticianBot, targetPct: 52, knownDeltaPct: -12 },
  { id: 'Whist:  Strategist vs Tactician', def: cutthroatWhist, seatZero: benchStrategist, others: tacticianBot, targetPct: 29 },
  { id: 'OhHell: Strategist vs Tactician', def: ohHell,        seatZero: benchStrategist, others: tacticianBot, targetPct: 44, handCycle: 19 },
  { id: 'Hearts: Strategist vs Tactician', def: hearts,        seatZero: benchStrategist, others: tacticianBot, targetPct: 27 },
  { id: 'Wizard: Strategist vs Tactician', def: wizard,        seatZero: benchStrategist, others: tacticianBot, targetPct: 46, handCycle: 15 },

  // Saboteur floor (vs 3×Tactician — well-defined where moon-shoots can't game it).
  // Both rows downstream of SS/Whist Tactician strength; documented in STAGE2_PLAN.
  { id: 'SS:     Saboteur   vs Tactician', def: sloppySeconds, seatZero: saboteurBot,    others: tacticianBot, targetPct: 5, knownDeltaPct: +6  },
  { id: 'Whist:  Saboteur   vs Tactician', def: cutthroatWhist, seatZero: saboteurBot,    others: tacticianBot, targetPct: 5, knownDeltaPct: +13 },
];

// ─── Runner ─────────────────────────────────────────────────────────────────

function fmtPct(p: number): string {
  return `${(p * 100).toFixed(1).padStart(5)}%`;
}

const DEFAULT_TOLERANCE_PCT = 8;

function delta(observed: number, row: Row): { display: string; drifted: boolean } {
  const observedPct = observed * 100;
  const expectedPct = row.targetPct + (row.knownDeltaPct ?? 0);
  const tolerance = row.tolerancePct ?? DEFAULT_TOLERANCE_PCT;
  const drifted = Math.abs(observedPct - expectedPct) > tolerance;
  // Display delta vs HISTORICAL target so the artifact baseline stays visible.
  const histDiff = observedPct - row.targetPct;
  const sign = histDiff >= 0 ? '+' : '';
  const marker = drifted ? '*' : ' ';
  const knownTag = row.knownDeltaPct ? ' (known)' : '';
  return {
    display: `${marker} ${sign}${histDiff.toFixed(1).padStart(4)}pp${knownTag}`,
    drifted,
  };
}

function runLegacy(N: number, strict: boolean): void {
  const stratBudget = fullStrategistBudget ? 'adaptive 200/350/500' : '80';
  console.log(`Trystero empirical-ladder benchmark (N=${N} hands per row)`);
  console.log(
    `"*" = drift > ${DEFAULT_TOLERANCE_PCT}pp from current baseline (target + known delta).`,
  );
  console.log(`"(known)" = STAGE2_PLAN-documented offset from the artifact baked into the gate.`);
  console.log(`Strategist iteration budget: ${stratBudget}`);
  if (strict && !fullStrategistBudget) {
    console.log(
      `WARNING: --strict without --strategist=full: the Strategist targets were`,
    );
    console.log(`         measured at the full adaptive budget; expect ~9pp shortfalls.`);
  }
  if (strict && N < 500) {
    console.log(
      `WARNING: --strict at N=${N}: 1-sigma binomial variance is ~${(50 / Math.sqrt(N)).toFixed(1)}pp.`,
    );
    console.log(`         Expect occasional false drifts; N≥500 is the recommended gate.`);
  }
  console.log();
  console.log('Match-up                          Observed   Target   Delta');
  console.log('─'.repeat(72));

  const t0 = Date.now();
  let driftedRows = 0;

  for (const row of rows) {
    const start = Date.now();
    const share = winShare(row.def, row.seatZero, row.others, N, 17, row.partner, row.handCycle);
    const elapsed = ((Date.now() - start) / 1000).toFixed(1);
    const d = delta(share, row);
    if (d.drifted) driftedRows++;
    console.log(
      `${row.id}   ${fmtPct(share)}   ${row.targetPct.toString().padStart(3)}%   ${d.display}   (${elapsed}s)`,
    );
  }

  const totalSec = ((Date.now() - t0) / 1000).toFixed(1);
  console.log('─'.repeat(72));
  console.log(
    `Total: ${totalSec}s. Drifted rows (>${DEFAULT_TOLERANCE_PCT}pp from baseline): ${driftedRows}/${rows.length}`,
  );
  if (driftedRows > 0) {
    console.log();
    console.log('NOTE: drift may reflect sample variance at small N. Bump N for tighter');
    console.log('numbers (the artifact reports use N=1000). Drift at N≥500 likely indicates a');
    console.log('real divergence — see STAGE2_PLAN.md "What\'s left after the four');
    console.log('buckets" for the documented historical gaps already absorbed via knownDeltaPct.');
  }
  if (strict && driftedRows > 0) {
    process.exit(1);
  }
}

// ─── Gate mode (--seeds) ────────────────────────────────────────────────────
//
// Baselines the gate compares against: the pooled mean of each row, measured
// with the weekly configuration (N=500 per seed, seeds 17 / 10000017 /
// 20000017, --strategist=full). These are "what this code base did on the
// recorded date" — NOT the artifact's targets and NOT a claim of strength relative
// to the Stage 1 artifact (for that, read the legacy table's Delta column).
//
// Tolerance. The interval already absorbs the new run's sampling noise; the
// tolerance absorbs the rest: (a) the baseline is itself an estimate (SE
// ≈ 0.8-1.3pp per share row at 1500 hands, ≈ 7 pts/board for Bridge), so after a
// behaviour-neutral change that reshuffles trajectories the new-minus-baseline
// difference has SE ≈ √2·SE; and (b) some thirty rows are tested at once. With a
// 3pp tolerance a share row fails only when |observed − baseline| > 1.96·SE +
// 3pp ≈ 3.2 SEs of the difference (p ≈ 0.0015 per row, ≈ 4 % for the whole
// table) — while any real shift beyond ~5-6pp is caught. An unchanged code
// base reproduces the baseline bit-for-bit (every job is seeded), so a red
// gate always means the bots' play changed.
//
// Measured 2026-09-27 on a 4-core container: 9m54s wall (--jobs=4), 28.7
// CPU-minutes — Hearts Strategist (~11 CPU-min) and Hearts Forecaster (~6)
// dominate. On a 2-vCPU runner expect ~15-20 min. (The Bridge row's three
// per-seed means landing within 1 point of each other is chance: at N=100 the
// same seeds spread 600-654.)
//
// When a change deliberately moves a row: re-run the weekly command, paste the
// new pooled means here, and bump the date. Do not widen a tolerance to pass.
const GATE_BASELINE_DATE = '2026-09-27';
const GATE_BASELINE_CONFIG = 'N=500 per seed × seeds 17,10000017,20000017, --strategist=full';
const DEFAULT_GATE_TOLERANCE_PCT = 3;

/** Pooled mean per row id (whitespace-normalized); % for win share, points/board for Bridge. */
const GATE_BASELINES: Readonly<Record<string, number>> = {
  // The six Oh Hell and Wizard rows re-recorded 2026-12-07 (same N, seeds and
  // budget) when both games became a series of hands of changing size and Oh
  // Hell took the standard scoring: the rows now draw the hand number over the
  // whole series (handCycle), where they used to play seven-card hands only.
  // The four SS rows re-recorded 2026-12-05 (same N, seeds and budget) when the
  // SS Tactician began looking a trick ahead (bots/ssLookahead.ts): it now
  // beats Random 41 % (was 28.8) and every bot seated against it scores less.
  'SS: Tactician vs Random': 41.4, // SE 1.27; per seed 42.7 / 40.3 / 41.2
  'Whist: Tactician vs Random': 37.3, // SE 1.16; per seed 36.5 / 40.8 / 34.5
  'OhHell: Tactician vs Random': 44.4, // per seed 48.0 / 42.3 / 42.9 (2026-12-07, over the series)
  'Hearts: Tactician vs Random': 59.1, // SE 1.09; per seed 59.4 / 58.0 / 59.8
  'Wizard: Tactician vs Random': 55.0, // per seed 56.2 / 54.9 / 53.9 (2026-12-17, the Tactician ducks once its bid is made and bids a trick per five or six cards)
  'SS: Forecaster vs Tactician': 32.7, // SE 1.21; per seed 35.0 / 29.1 / 34.0 (2026-12-05)
  'Whist: Forecaster vs Tactician': 38.8, // per seed 37.6 / 41.2 / 37.6 (2026-12-14; was 26.5, recorded before the Forecaster was anchored on the Tactician's card in 4.0)
  'OhHell: Forecaster vs Tactician': 39.0, // per seed 38.4 / 38.9 / 39.8 (2026-12-07, over the series)
  // Re-recorded 2026-12-12 (same N, seeds and budget): the anchored Forecaster of 4.0 had moved it to
  // 30.0 (per seed 31.5 / 29.2 / 29.4 on main), and the planned moon and the margin reward read 31.1.
  'Hearts: Forecaster vs Tactician': 31.1, // SE 1.05; per seed 32.1 / 29.3 / 31.8
  'Wizard: Forecaster vs Tactician': 40.5, // per seed 42.0 / 38.8 / 40.7 (2026-12-17, against the stronger Tactician)
  'SS: Strategist vs Tactician': 39.7, // per seed 40.2 / 41.7 / 37.2 (2026-12-05)
  'Whist: Strategist vs Tactician': 30.7, // SE 1.10; per seed 30.6 / 33.1 / 28.5
  'OhHell: Strategist vs Tactician': 31.0, // per seed 29.5 / 34.4 / 29.0 (2026-12-17, against the Tactician that ducks once its bid is made)
  'Hearts: Strategist vs Tactician': 27.4, // SE 1.03; per seed 27.4 / 27.0 / 27.8
  'Wizard: Strategist vs Tactician': 30.4, // per seed 32.9 / 27.8 / 30.6 (2026-12-17, against the stronger Tactician)
  'SS: Saboteur vs Tactician': 10.9, // per seed 9.8 / 11.1 / 11.8 (2026-12-05)
  'Whist: Saboteur vs Tactician': 13.1, // SE 0.79; per seed 14.2 / 13.6 / 11.3
  // Re-recorded 2026-12-13 (same N, seeds and budget): main read 640.9 (per seed 632.7 / 641.7 / 648.2,
  // the 2026-09 baseline of 610.8 still inside its interval), and the bidder's replies to the
  // opponents' bidding (free bids, penalty and negative doubles, bids over interference) read 731.6:
  // a seat that bids at random is now answered instead of passed over.
  'Bridge: Forecaster vs Random (net pts/board)': 731.6, // SE 19.3; per seed 737.9 / 743.9 / 713.1
  // Recorded 2026-09-30 (same N, seeds and budget) on the partner-aware Tactician (ROADMAP 5).
  'Spades: Tactician vs Random': 94.9, // SE 0.56; per seed 95.4 / 94.2 / 95.2
  // Recorded 2026-12-04 (same N, seeds and budget). Diminishing Whist deals hand
  // numbers uniformly over its 7→1 cycle (`handCycle`); the Euchre rows are
  // partnership rows (seat 0 + partner vs seats 1 + 3), like Spades. Note the
  // Euchre Forecaster PAIR loses to a Tactician pair, and the Diminishing
  // Forecaster is level with the Tactician: recorded as they stand, not targets.
  // The two Diminishing rows re-recorded 2026-12-05 when its trump came to be
  // turned from the stock (both passed before; recorded to the new means).
  'Diminishing: Tactician vs Random': 31.6, // per seed 32.6 / 34.1 / 28.2
  'Diminishing: Forecaster vs Tactician': 24.1, // per seed 24.2 / 26.8 / 21.4
  // The Euchre rows were re-recorded 2026-12-05 after the order-up thresholds
  // changed (PR 72): the Forecaster row moved 44.3 → 46.9 (inside tolerance),
  // the Tactician row's mean is unchanged by chance (per seed 68.4 / 66.8 / 69.0 before).
  'Euchre: Tactician vs Random': 76.3, // per seed 78.6 / 74.0 / 76.4 (2026-12-17, the Tactician goes alone; Random never does well alone)
  'Euchre: Forecaster vs Tactician': 53.6, // per seed 54.2 / 53.8 / 52.8 (2026-12-14; was 46.9, before the 4.0 anchor)
  // Recorded 2026-12-05 (same N, seeds and budget), the first gate rows for the
  // three newest games. Knockout Whist draws the hand size over 7→1 like
  // Diminishing; Ninety-Nine is three-handed (fair share 33.3 %, dealer drawn
  // from the three playing seats); Five Hundred is a partnership row. As with
  // Diminishing, the Knockout Forecaster is no better than a Tactician per hand
  // (24.4 % against a 25 % fair share): recorded as it stands, not a target.
  'Knockout: Tactician vs Random': 31.6, // SE 1.08; per seed 32.6 / 34.1 / 28.2
  'Knockout: Forecaster vs Tactician': 24.4, // SE 0.98; per seed 24.4 / 27.0 / 21.9
  'NinetyNine: Tactician vs Random': 46.6, // SE 1.26; per seed 50.9 / 44.0 / 44.9
  'NinetyNine: Forecaster vs Tactician': 51.9, // SE 1.24; per seed 53.1 / 50.0 / 52.7
  'FiveHundred: Tactician vs Random': 99.5, // SE 0.19; per seed 99.8 / 99.6 / 99.0
  'FiveHundred: Forecaster vs Tactician': 64.2, // SE 1.18; per seed 62.7 / 63.2 / 66.6
  // Recorded 2026-12-07 when Black Maria shipped (three-handed, fair share
  // 33.3 %; a hand's winner is the lowest of the three players' scores). The
  // Forecaster's edge over the Tactician is in points (about 4 a hand in the
  // Arena) more than in hands won outright.
  'BlackMaria: Tactician vs Random': 85.4, // per seed 87.5 / 84.0 / 84.8
  'BlackMaria: Forecaster vs Tactician': 40.0, // per seed 41.7 / 38.7 / 39.7 (2026-12-14; was 34.5, before the 4.0 anchor)
  // Recorded 2026-12-07 (same N, seeds and budget), the first rows for Romanian
  // Whist and Contract Whist; both draw the hand number over the whole series.
  'Romanian: Tactician vs Random': 41.8, // per seed 43.6 / 43.0 / 38.7
  'Romanian: Forecaster vs Tactician': 34.7, // per seed 35.0 / 35.5 / 33.6
  'Contract: Tactician vs Random': 44.2, // per seed 44.8 / 45.4 / 42.5
  'Contract: Forecaster vs Tactician': 37.6, // per seed 39.4 / 38.2 / 35.2
  // Recorded 2026-12-07 when Pitch shipped. Random bids at random (Smudge one
  // time in five) and is set back most hands, so the Tactician pair wins nearly
  // every hand against it.
  'Pitch: Tactician vs Random': 88.7, // per seed 86.9 / 89.5 / 89.7
  'Pitch: Forecaster vs Tactician': 56.0, // per seed 57.0 / 56.0 / 55.0
  // Recorded 2026-12-07 when Bid Whist shipped. Random bids the least it may
  // but names trump and discards at random, and is set most hands.
  'BidWhist: Tactician vs Random': 92.7, // per seed 93.2 / 91.8 / 93.0
  'BidWhist: Forecaster vs Tactician': 64.5, // per seed 63.6 / 63.8 / 66.2 (2026-12-14; was 59.1, before the 4.0 anchor)
  // Pinochle shipped 2026-12-09. The Forecaster wins no more hands than the
  // Tactician (its edge is in points: the arena's +0.015 ± 0.014 of the reward
  // scale), so its row is a tripwire for drift, not a claim of strength.
  'Pinochle: Tactician vs Random': 88.5, // per seed 88.4 / 87.8 / 89.2
  'Pinochle: Forecaster vs Tactician': 50.5, // per seed 51.4 / 49.4 / 50.6
  // Rook shipped 2026-12-14. Random bids the least it may, lays away and names
  // at random.
  'Rook: Tactician vs Random': 83.3, // per seed 84.2 / 82.0 / 83.6
  'Rook: Forecaster vs Tactician': 62.5, // per seed 61.0 / 63.2 / 63.2
  // Skat shipped 2026-12-14 (three-handed, fair share 33.3 %). A hand is won
  // by the top score at the table, and two of the three chairs defend, so one
  // strong chair moves the share slowly: the Forecaster's edge shows in the
  // Arena's score (+0.047 ± 0.038), hardly here. A tripwire, as in Pinochle.
  'Skat: Tactician vs Random': 55.1, // per seed 54.8 / 56.8 / 53.7
  'Skat: Forecaster vs Tactician': 34.0, // per seed 33.8 / 34.7 / 33.4
};

/**
 * Bridge row tolerance, points per board: ≈ 2.6 × the baseline's SE (6.96), the
 * same ratio as 3pp to the share rows' ~1.15pp SE, i.e. the same ~3.2σ rule.
 */
const BRIDGE_TOLERANCE_POINTS = 18;

/** Default base seeds: 17 (so seed 1 of a gate run IS the legacy run) then 10M apart — no deal overlap below N≈9900. */
function defaultGateSeeds(count: number): number[] {
  return Array.from({ length: count }, (_, k) => 17 + k * 10_000_000);
}

type GateMetric = 'winShare' | 'pointsPerBoard';

interface GateRow {
  /** Whitespace-normalized row id, e.g. "SS: Tactician vs Random". */
  readonly id: string;
  readonly metric: GateMetric;
  /** Samples are multiplied by this for display/JSON (100 → percent). */
  readonly scale: number;
  readonly unit: '%' | 'points/board';
  readonly samples: (n: number, seed: number) => number[];
  readonly baseline: number | undefined;
  readonly tolerance: number;
  /** Artifact target, win-share rows only (context; not gated). */
  readonly targetPct?: number;
  /** Scheduling hint: lower runs first so the slow rows don't straggle. */
  readonly cost: number;
}

const normId = (id: string): string => id.replace(/\s+/g, ' ').trim();

const gateRows: readonly GateRow[] = [
  ...rows.map((row): GateRow => {
    const id = normId(row.id);
    return {
      id,
      metric: 'winShare',
      scale: 100,
      unit: '%',
      samples: (n, seed) => shareSamples(row.def, row.seatZero, row.others, n, seed, row.partner, row.handCycle),
      baseline: GATE_BASELINES[id],
      tolerance: DEFAULT_GATE_TOLERANCE_PCT,
      targetPct: row.targetPct,
      cost: row.seatZero === benchStrategist ? 1 : row.seatZero === forecasterBot ? 2 : 3,
    };
  }),
  {
    // Forecaster partnership (N/S) vs Random partnership (E/W): mean NET
    // points per board. A win share would saturate here (Forecaster wins
    // almost every board against random calls), so the row gates the size of
    // the edge instead.
    id: 'Bridge: Forecaster vs Random (net pts/board)',
    metric: 'pointsPerBoard',
    scale: 1,
    unit: 'points/board',
    samples: (n, seed) => bridgeNetSamples(forecasterBot, randomBot, n, seed),
    baseline: GATE_BASELINES['Bridge: Forecaster vs Random (net pts/board)'],
    tolerance: BRIDGE_TOLERANCE_POINTS,
    cost: 0,
  },
];

interface GateJob {
  readonly rowIndex: number;
  readonly seed: number;
  readonly n: number;
}

interface GateJobResult extends GateJob {
  readonly samples: number[];
  readonly ms: number;
}

function runJob(job: GateJob): GateJobResult {
  // Start every job from a cold Strategist so a (row, seed) result never
  // depends on which job ran before it in the same process.
  benchStrategist.clearCache();
  const start = Date.now();
  const samples = gateRows[job.rowIndex]!.samples(job.n, job.seed);
  return { ...job, samples, ms: Date.now() - start };
}

/** Child-process side: answer jobs until the parent disconnects. */
function runWorker(): void {
  process.on('message', (job: GateJob) => {
    try {
      process.send!({ ok: runJob(job) });
    } catch (err) {
      process.send!({ error: err instanceof Error ? (err.stack ?? err.message) : String(err) });
    }
  });
}

async function runJobs(jobs: readonly GateJob[], parallel: number): Promise<GateJobResult[]> {
  if (parallel <= 1) return jobs.map(runJob);
  const queue = [...jobs];
  const results: GateJobResult[] = [];
  const script = fileURLToPath(import.meta.url);
  const childArgs = ['--ladder-worker', ...(fullStrategistBudget ? ['--strategist=full'] : [])];
  const workers = Array.from({ length: Math.min(parallel, jobs.length) }, () =>
    new Promise<void>((resolve, reject) => {
      const child = fork(script, childArgs, { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
      const next = (): void => {
        const job = queue.shift();
        if (job) child.send(job);
        else {
          child.disconnect();
          resolve();
        }
      };
      child.on('message', (msg: { ok?: GateJobResult; error?: string }) => {
        if (msg.error !== undefined || !msg.ok) {
          child.kill();
          reject(new Error(`bench worker failed: ${msg.error ?? 'no result'}`));
          return;
        }
        results.push(msg.ok);
        const r = msg.ok;
        process.stderr.write(
          `  done ${gateRows[r.rowIndex]!.id} seed=${r.seed} (${(r.ms / 1000).toFixed(1)}s; ${results.length}/${jobs.length})\n`,
        );
        next();
      });
      child.on('exit', (code) => {
        if (code !== 0 && code !== null) reject(new Error(`bench worker exited with code ${code}`));
      });
      next();
    }),
  );
  await Promise.all(workers);
  return results;
}

/** The `--json` document. Values are in display units (percent for win share). */
interface GateReport {
  readonly schema: 'trystero-bench-gate/1';
  readonly generatedAt: string;
  /** `GITHUB_SHA` when set (CI), else null. */
  readonly gitSha: string | null;
  /** Hands (boards for Bridge) per seed per row. */
  readonly n: number;
  readonly seeds: readonly number[];
  readonly strategistBudget: 'full' | 'iter80';
  readonly confidence: 0.95;
  readonly statistic: string;
  readonly baselineDate: string;
  readonly baselineConfig: string;
  /** Whether this run used the configuration the baselines were measured with. */
  readonly matchesBaselineConfig: boolean;
  /** The `--only` filter when rows were subset, else null. */
  readonly only: string | null;
  readonly passed: boolean;
  readonly failedRows: readonly string[];
  readonly wallSeconds: number;
  readonly rows: readonly {
    readonly id: string;
    readonly metric: GateMetric;
    readonly unit: '%' | 'points/board';
    /** Pooled sample count (n × seeds). */
    readonly count: number;
    readonly mean: number;
    readonly stdError: number;
    readonly ci95: readonly [number, number];
    readonly perSeed: readonly { readonly seed: number; readonly mean: number }[];
    readonly baseline: number | null;
    readonly tolerance: number;
    /** Distance of the baseline outside the CI (0 inside); fails when > tolerance. */
    readonly baselineOutsideCi: number | null;
    readonly passed: boolean;
    readonly targetPct: number | null;
    readonly cpuSeconds: number;
  }[];
  /** The console table, for pasting into an issue body. */
  readonly table: string;
}

function parseSeeds(spec: string): number[] {
  if (spec.includes(',')) {
    const seeds = spec.split(',').filter((x) => x.trim() !== '').map((x) => Number(x.trim()));
    if (seeds.length === 0 || seeds.some((x) => !Number.isInteger(x) || x < 0)) {
      throw new Error(`bad --seeds list: ${spec}`);
    }
    if (new Set(seeds).size !== seeds.length) throw new Error(`duplicate seed in --seeds: ${spec}`);
    return seeds;
  }
  const count = Number(spec);
  if (!Number.isInteger(count) || count < 1 || count > 20) throw new Error(`bad --seeds count: ${spec} (1..20, or a comma list)`);
  return defaultGateSeeds(count);
}

async function runGate(opts: {
  N: number;
  seeds: readonly number[];
  strict: boolean;
  jsonPath: string | undefined;
  jobs: number;
  only: string | undefined;
}): Promise<void> {
  const { N, seeds, strict, jsonPath, jobs, only } = opts;
  const selected = gateRows
    .map((row, rowIndex) => ({ row, rowIndex }))
    .filter(({ row }) => only === undefined || row.id.toLowerCase().includes(only.toLowerCase()));
  if (selected.length === 0) {
    console.error(`--only=${only ?? ''} matches no row`);
    process.exit(2);
  }
  const defaultSeeds = defaultGateSeeds(3);
  const matchesBaselineConfig =
    N === 500 && fullStrategistBudget && seeds.length === 3 && seeds.every((s, i) => s === defaultSeeds[i]);

  const header: string[] = [];
  header.push(`Trystero bench gate — N=${N} per seed × ${seeds.length} seed(s) = ${N * seeds.length} pooled hands (boards) per row`);
  header.push(`Seeds: ${seeds.join(', ')}   Strategist budget: ${fullStrategistBudget ? 'adaptive 200/350/500' : '80'}   Jobs: ${jobs}`);
  header.push(`Statistic: pooled per-hand mean; 95% CI = mean ± ${Z95.toFixed(2)}·s/√n over all pooled hands.`);
  header.push(`A row FAILS when its recorded baseline lies outside the CI by more than its tolerance.`);
  header.push(`Baselines: ${GATE_BASELINE_DATE} (${GATE_BASELINE_CONFIG}).`);
  header.push(`This measures drift from the recorded baseline, NOT strength vs the Stage 1 artifact.`);
  if (!matchesBaselineConfig) {
    header.push(`NOTE: not the baseline configuration — the CI still applies, but expect wider intervals.`);
  }
  for (const line of header) console.log(line);
  console.log();

  const t0 = Date.now();
  const jobList: GateJob[] = [];
  for (const { rowIndex } of [...selected].sort((a, b) => a.row.cost - b.row.cost)) {
    for (const seed of seeds) jobList.push({ rowIndex, seed, n: N });
  }
  const results = await runJobs(jobList, jobs);
  const wallSeconds = (Date.now() - t0) / 1000;

  const fmt = (_row: GateRow, v: number): string => v.toFixed(1);
  const table: string[] = [];
  const colHead = `${'Match-up'.padEnd(46)} ${'Mean'.padStart(7)}  ${'95% CI'.padEnd(17)} ${'Baseline'.padStart(8)} ${'Tol'.padStart(6)}  ${'Per seed'.padEnd(22)} Result`;
  table.push(colHead);
  table.push('─'.repeat(colHead.length + 4));

  const reportRows: GateReport['rows'][number][] = [];
  for (const { row, rowIndex } of selected) {
    const perSeedResults = seeds.map((seed) => results.find((r) => r.rowIndex === rowIndex && r.seed === seed)!);
    const pooled = perSeedResults.flatMap((r) => r.samples.map((x) => x * row.scale));
    const sum = summarize(pooled);
    const perSeed = perSeedResults.map((r) => ({ seed: r.seed, mean: summarize(r.samples.map((x) => x * row.scale)).mean }));
    const decision = row.baseline === undefined ? null : gateDecision(sum, row.baseline, row.tolerance);
    const passed = decision?.passed ?? false;
    const unitMark = row.metric === 'winShare' ? '%' : '';
    const result = decision === null ? 'FAIL (no baseline)' : passed ? 'ok' : `FAIL (${fmt(row, decision.outside)} outside CI)`;
    table.push(
      `${row.id.padEnd(46)} ${(fmt(row, sum.mean) + unitMark).padStart(7)}  ${`[${fmt(row, sum.lo)}, ${fmt(row, sum.hi)}]`.padEnd(17)} ${(row.baseline === undefined ? '—' : fmt(row, row.baseline) + unitMark).padStart(8)} ${('±' + fmt(row, row.tolerance)).padStart(6)}  ${perSeed.map((p) => fmt(row, p.mean)).join(' ').padEnd(22)} ${result}`,
    );
    reportRows.push({
      id: row.id,
      metric: row.metric,
      unit: row.unit,
      count: sum.n,
      mean: sum.mean,
      stdError: sum.se,
      ci95: [sum.lo, sum.hi],
      perSeed,
      baseline: row.baseline ?? null,
      tolerance: row.tolerance,
      baselineOutsideCi: decision?.outside ?? null,
      passed,
      targetPct: row.targetPct ?? null,
      cpuSeconds: perSeedResults.reduce((a, r) => a + r.ms, 0) / 1000,
    });
  }
  const failedRows = reportRows.filter((r) => !r.passed).map((r) => r.id);
  table.push('─'.repeat(colHead.length + 4));
  table.push(
    `Wall time: ${wallSeconds.toFixed(1)}s. Failed rows: ${failedRows.length}/${reportRows.length}` +
      (failedRows.length > 0 ? ` — ${failedRows.join('; ')}` : ''),
  );
  for (const line of table) console.log(line);

  if (jsonPath !== undefined) {
    const report: GateReport = {
      schema: 'trystero-bench-gate/1',
      generatedAt: new Date().toISOString(),
      gitSha: process.env.GITHUB_SHA ?? null,
      n: N,
      seeds,
      strategistBudget: fullStrategistBudget ? 'full' : 'iter80',
      confidence: 0.95,
      statistic: 'pooled per-hand mean; 95% CI = mean ± 1.96·s/√n (s = per-hand sample SD over all seeds)',
      baselineDate: GATE_BASELINE_DATE,
      baselineConfig: GATE_BASELINE_CONFIG,
      matchesBaselineConfig,
      only: only ?? null,
      passed: failedRows.length === 0,
      failedRows,
      wallSeconds,
      rows: reportRows,
      table: [...header, '', ...table].join('\n'),
    };
    writeFileSync(jsonPath, JSON.stringify(report, null, 2) + '\n');
    console.log(`Wrote ${jsonPath}`);
  }
  if (strict && failedRows.length > 0) process.exit(1);
}

// ─── Entry point ────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (argv.includes('--ladder-worker')) {
    runWorker();
    return;
  }
  // `--json <path>` takes the next argument; everything else is `--flag` or
  // `--flag=value`, and the first bare argument is N.
  let jsonPath: string | undefined;
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--json') jsonPath = argv[++i];
    else if (a.startsWith('--json=')) jsonPath = a.slice('--json='.length);
    else if (!a.startsWith('--')) positional.push(a);
  }
  const flag = (name: string): string | undefined =>
    argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  const nArg = positional[0];
  const N = nArg ? parseInt(nArg, 10) : 100;
  const strict = argv.includes('--strict');
  if (!Number.isFinite(N) || N <= 0) {
    console.error(`bad N: ${nArg}`);
    process.exit(2);
  }

  const seedsSpec = flag('seeds');
  if (seedsSpec === undefined) {
    if (jsonPath !== undefined || flag('only') !== undefined) {
      console.error('--json and --only need gate mode: add --seeds=K (e.g. --seeds=3)');
      process.exit(2);
    }
    runLegacy(N, strict);
    return;
  }

  if (argv.includes('--json') && (jsonPath === undefined || jsonPath === '')) {
    console.error('--json needs a path');
    process.exit(2);
  }
  let seeds: number[];
  try {
    seeds = parseSeeds(seedsSpec);
  } catch (err) {
    console.error((err as Error).message);
    process.exit(2);
  }
  const overlaps = overlappingSeeds(seeds, N);
  if (overlaps.length > 0) {
    console.error(
      `seeds ${overlaps.map(([a, b]) => `${a}/${b}`).join(', ')} overlap at N=${N} (a run uses seed + i·1009): ` +
        'the pooled hands would not be independent. Space seeds further apart.',
    );
    process.exit(2);
  }
  if (strict && !fullStrategistBudget) {
    console.error('--seeds … --strict needs --strategist=full: the gate baselines were measured at the full budget.');
    process.exit(2);
  }
  const jobsArg = flag('jobs');
  const jobs = jobsArg === undefined ? availableParallelism() : parseInt(jobsArg, 10);
  if (!Number.isInteger(jobs) || jobs < 1) {
    console.error(`bad --jobs: ${jobsArg}`);
    process.exit(2);
  }
  await runGate({ N, seeds, strict, jsonPath, jobs, only: flag('only') });
}

void main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
