// Empirical-ladder benchmark.
//
// Runs the documented v3.0 match-ups at a configurable N (hands) and prints
// a table comparing observed win-share against the targets from
// artifact/PROJECT.md §9. Matches v3.0's methodology: per-HAND win share
// over independent hands (NOT per-match — match wins compound per-hand edges
// massively).
//
// Usage:
//   tsx bench/empirical-ladder.ts                       # N=100 hands (default)
//   tsx bench/empirical-ladder.ts 500                   # N=500
//   tsx bench/empirical-ladder.ts 1000                  # full v3.0 sample size
//   tsx bench/empirical-ladder.ts 500 --strict          # CI gate: fail on drift > 8pp
//   tsx bench/empirical-ladder.ts 500 --strategist=full # full adaptive 200/350/500 budget

import {
  forecasterBot,
  randomBot,
  randomCall,
  saboteurBot,
  tacticianBot,
  makeStrategistBot,
} from '../src/bots/index.js';
import type { BotStrategy } from '../src/bots/index.js';
import {
  hearts,
  ohHell,
  sloppySeconds,
  whist,
  wizard,
} from '../src/games/index.js';
import type { GameDef, HandState, Move, SeatIndex } from '../src/core/types.js';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { mulberry32 } from '../src/modules/prng.js';

// ─── Engine driver ──────────────────────────────────────────────────────────

// Per-hand PRNG pool. Bots that read ctx.rng (Random, Forecaster,
// Strategist) need a PRNG whose state ADVANCES across calls — otherwise
// `mulberry32(seed + seat)` returns the same first value every move and
// Random degenerates from "uniform over legal moves" to "deterministic
// function of (seed, seat, legalLen)." That subtle correlation was
// systematically biasing Random opponents (and the SS Tactician baseline
// downstream) by ~8pp.
//
// `rngPool` gives each (phase, seat) a stable PRNG for the duration of
// one playHand call; nextMove reads from it.
type RngPool = ReadonlyMap<string, ReturnType<typeof mulberry32>>;

function makeRngPool(seed: number): RngPool {
  const pool = new Map<string, ReturnType<typeof mulberry32>>();
  for (const seat of [0, 1, 2, 3] as const) {
    pool.set(`bid:${seat}`, mulberry32(seed + seat));
    pool.set(`pass:${seat}`, mulberry32(seed + 100 + seat));
    pool.set(`play:${seat}`, mulberry32(seed + 1000 + seat));
  }
  return pool;
}

function nextMove(
  def: GameDef,
  bots: readonly BotStrategy[],
  state: HandState,
  rngPool: RngPool,
): Move {
  switch (state.phase.kind) {
    case 'bidding': {
      const seat = state.phase.bidder;
      const bot = bots[seat]!;
      const ctx = { state, def, seat, rng: rngPool.get(`bid:${seat}`)! };
      return { kind: 'bid', seat, bid: bot.chooseBid ? bot.chooseBid(ctx) : 0 };
    }
    case 'passing': {
      const next = state.phase.pass.selections.findIndex((s) => s === null);
      const seat = next as SeatIndex;
      const bot = bots[seat]!;
      const ctx = { state, def, seat, rng: rngPool.get(`pass:${seat}`)! };
      const cards = bot.choosePass
        ? bot.choosePass(ctx)
        : state.hands[seat].slice(0, def.passing?.passSize ?? 0);
      return { kind: 'passSelect', seat, cards };
    }
    case 'auction': {
      const seat = state.phase.toCall;
      const bot = bots[seat]!;
      const ctx = { state, def, seat, rng: rngPool.get(`bid:${seat}`)! };
      return { kind: 'call', seat, call: bot.chooseCall ? bot.chooseCall(ctx) : randomCall(ctx) };
    }
    case 'playing': {
      const seat = state.phase.currentPlayer;
      const bot = bots[seat]!;
      const ctx = { state, def, seat, rng: rngPool.get(`play:${seat}`)! };
      return { kind: 'play', seat, card: bot.chooseCard(ctx) };
    }
    case 'scoring':
      throw new Error('cannot move in scoring');
  }
}

function playHand(
  def: GameDef,
  bots: readonly BotStrategy[],
  seed: number,
  dealer: SeatIndex,
  passOffset: 0 | 1 | 2,
) {
  // v3.0's batched simulator randomizes both the dealer and (for Hearts)
  // the pass direction per hand. The port's makeMatch+dealHand hardcodes
  // seat 0 as the first-hand dealer; we synthesize match state to land on
  // the chosen dealer (rotation: dealHand bumps to (match.dealer + 1) % 4)
  // and on a chosen Hearts pass direction (Hearts' direction function maps
  // handNumber → {left, right, across, none} on a (n-1)%4 cycle). Picking
  // handNumber ∈ {5, 6, 7} via passOffset ∈ {0, 1, 2} yields {left, right,
  // across} respectively, matching v3.0's directions[Math.floor(rng * 3)].
  const base = makeMatch(def);
  const match = {
    ...base,
    handNumber: passOffset + 4,
    dealer: ((dealer - 1 + 4) % 4) as SeatIndex,
  };
  let state = dealHand(def, match, mulberry32(seed));
  const rngPool = makeRngPool(seed);
  let safety = 1500;
  while (state.phase.kind !== 'scoring' && safety-- > 0) {
    state = applyMove(def, state, nextMove(def, bots, state, rngPool));
  }
  if (safety <= 0) throw new Error(`playHand: ${def.id} did not terminate`);
  return state;
}

/**
 * Per-hand winners as seats at the best score. Returns `[]` when no seat is
 * a valid winner (e.g. Oh Hell all-zero — everyone missed bid; SS no-second-
 * place, etc.). Ties at the best score are ALL returned: callers compute
 * partial credit (1/N) per the v3.0 PROJECT.md §9 reporting convention.
 * (v3.0's PROJECT.md numbers — Hearts ~59% Tactician, Whist ~37%, etc. —
 * empirically match the 1/N-on-ties measure, not the strict-only measure.)
 */
function winnersOf(def: GameDef, state: HandState): SeatIndex[] {
  if (state.phase.kind !== 'scoring') throw new Error('winnersOf: not in scoring');
  const scores = state.phase.result.handScores;
  if (def.lowScoreWins) {
    const lo = Math.min(...scores);
    return [0, 1, 2, 3].filter((i) => scores[i as SeatIndex] === lo) as SeatIndex[];
  }
  const hi = Math.max(...scores);
  // Wizard (negativeScoreShift !== 0) lets a negative max stand as a real
  // winner. Other games require maxScore > 0 (an all-zero hand has no
  // meaningful winner — SS no-second-place, Oh Hell when everyone whiffed).
  const allowNeg = (def.botHints.negativeScoreShift ?? 0) !== 0;
  if (!allowNeg && hi <= 0) return [];
  return [0, 1, 2, 3].filter((i) => scores[i as SeatIndex] === hi) as SeatIndex[];
}

function winShare(
  def: GameDef,
  seatZero: BotStrategy,
  others: BotStrategy,
  hands: number,
  seed: number,
): number {
  const bots: readonly BotStrategy[] = [seatZero, others, others, others];
  // PRNG for dealer + pass-direction rotation. Deterministic per (def, seed)
  // so runs reproduce.
  const dealerRng = mulberry32(seed ^ 0xa11ce);
  const passRng = mulberry32(seed ^ 0xb0b1e);
  let credit = 0;
  for (let i = 0; i < hands; i++) {
    const dealer = dealerRng.nextInt(4) as SeatIndex;
    const passOffset = passRng.nextInt(3) as 0 | 1 | 2;
    const state = playHand(def, bots, seed + i * 1009, dealer, passOffset);
    const winners = winnersOf(def, state);
    if (winners.length === 0) continue;
    if (winners.includes(0 as SeatIndex)) credit += 1 / winners.length;
  }
  return credit / hands;
}

// ─── Benchmark rows ─────────────────────────────────────────────────────────
//
// Targets are from artifact/PROJECT.md §9 ("Empirical baselines"). Each row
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
  readonly others: BotStrategy;
  readonly targetPct: number; // documented v3.0 number
  readonly knownDeltaPct?: number; // accepted current-baseline offset (STAGE2_PLAN bucket findings)
  readonly tolerancePct?: number; // override default ±8pp tolerance
}

// Strategist iteration budget for the benchmark.
//
// Default: iter=80 (fast, gives directional Strategist numbers in seconds).
// Full:    v3.0's adaptive 200/350/500-by-cards-left, invoked via the
//          `--strategist=full` argument. Closer to v3.0's reported numbers
//          but the Strategist rows dominate runtime at this budget (~6×
//          slower than iter=80).
//
// Trigger: `npm run bench -- 500 --strategist=full`
const fullStrategistBudget = process.argv.includes('--strategist=full');
const benchStrategist = fullStrategistBudget
  ? makeStrategistBot()
  : makeStrategistBot({ iterations: 80 });

const rows: readonly Row[] = [
  // Tactician vs 3×Random
  { id: 'SS:     Tactician  vs Random   ', def: sloppySeconds, seatZero: tacticianBot,   others: randomBot,    targetPct: 37, knownDeltaPct: -9 },
  { id: 'Whist:  Tactician  vs Random   ', def: whist,         seatZero: tacticianBot,   others: randomBot,    targetPct: 37 },
  { id: 'OhHell: Tactician  vs Random   ', def: ohHell,        seatZero: tacticianBot,   others: randomBot,    targetPct: 32, knownDeltaPct: -10 },
  { id: 'Hearts: Tactician  vs Random   ', def: hearts,        seatZero: tacticianBot,   others: randomBot,    targetPct: 59 },
  { id: 'Wizard: Tactician  vs Random   ', def: wizard,        seatZero: tacticianBot,   others: randomBot,    targetPct: 36, knownDeltaPct: +11 },

  // Forecaster vs 3×Tactician — port-improvement-not-bug per STAGE2_PLAN bucket 2
  { id: 'SS:     Forecaster vs Tactician', def: sloppySeconds, seatZero: forecasterBot,  others: tacticianBot, targetPct: 17, knownDeltaPct: +31 },
  { id: 'Whist:  Forecaster vs Tactician', def: whist,         seatZero: forecasterBot,  others: tacticianBot, targetPct: 8,  knownDeltaPct: +13 },
  { id: 'OhHell: Forecaster vs Tactician', def: ohHell,        seatZero: forecasterBot,  others: tacticianBot, targetPct: 26, knownDeltaPct: +17 },
  { id: 'Hearts: Forecaster vs Tactician', def: hearts,        seatZero: forecasterBot,  others: tacticianBot, targetPct: 24 },
  { id: 'Wizard: Forecaster vs Tactician', def: wizard,        seatZero: forecasterBot,  others: tacticianBot, targetPct: 33, knownDeltaPct: +14 },

  // Strategist vs 3×Tactician. The targets were measured at v3.0's full
  // adaptive budget, so they only gate meaningfully under `--strategist=full`
  // (which CI's weekly bench-gate passes). At the default iter=80 budget the
  // SS and OhHell rows land ~9pp under target on the fixed seed — directional
  // numbers, not a regression. `--strict` warns when run at the reduced budget.
  { id: 'SS:     Strategist vs Tactician', def: sloppySeconds, seatZero: benchStrategist, others: tacticianBot, targetPct: 52 },
  { id: 'Whist:  Strategist vs Tactician', def: whist,         seatZero: benchStrategist, others: tacticianBot, targetPct: 29 },
  { id: 'OhHell: Strategist vs Tactician', def: ohHell,        seatZero: benchStrategist, others: tacticianBot, targetPct: 44 },
  { id: 'Hearts: Strategist vs Tactician', def: hearts,        seatZero: benchStrategist, others: tacticianBot, targetPct: 27 },
  { id: 'Wizard: Strategist vs Tactician', def: wizard,        seatZero: benchStrategist, others: tacticianBot, targetPct: 46 },

  // Saboteur floor (vs 3×Tactician — well-defined where moon-shoots can't game it).
  // Both rows downstream of SS/Whist Tactician strength; documented in STAGE2_PLAN.
  { id: 'SS:     Saboteur   vs Tactician', def: sloppySeconds, seatZero: saboteurBot,    others: tacticianBot, targetPct: 5, knownDeltaPct: +9  },
  { id: 'Whist:  Saboteur   vs Tactician', def: whist,         seatZero: saboteurBot,    others: tacticianBot, targetPct: 5, knownDeltaPct: +13 },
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
  // Display delta vs HISTORICAL target so v3.0 baseline stays visible.
  const histDiff = observedPct - row.targetPct;
  const sign = histDiff >= 0 ? '+' : '';
  const marker = drifted ? '*' : ' ';
  const knownTag = row.knownDeltaPct ? ' (known)' : '';
  return {
    display: `${marker} ${sign}${histDiff.toFixed(1).padStart(4)}pp${knownTag}`,
    drifted,
  };
}

function main(): void {
  // Accept `npm run bench -- 500` or `npm run bench -- 500 --strategist=full`
  // or `npm run bench -- --strategist=full` (defaults to N=100).
  // `--strict` exits non-zero on any drifted row (for CI gating).
  const nArg = process.argv.slice(2).find((a) => !a.startsWith('--'));
  const N = nArg ? parseInt(nArg, 10) : 100;
  const strict = process.argv.includes('--strict');
  if (!Number.isFinite(N) || N <= 0) {
    console.error(`bad N: ${nArg}`);
    process.exit(2);
  }

  const stratBudget = fullStrategistBudget ? 'adaptive 200/350/500' : '80';
  console.log(`Trystero empirical-ladder benchmark (N=${N} hands per row)`);
  console.log(
    `"*" = drift > ${DEFAULT_TOLERANCE_PCT}pp from current baseline (target + known delta).`,
  );
  console.log(`"(known)" = STAGE2_PLAN-documented offset from v3.0 baked into the gate.`);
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
    const share = winShare(row.def, row.seatZero, row.others, N, 17);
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
    console.log('numbers (v3.0 reports use N=1000). Drift at N≥500 likely indicates a');
    console.log('real divergence — see STAGE2_PLAN.md "What\'s left after the four');
    console.log('buckets" for the documented historical gaps already absorbed via knownDeltaPct.');
  }
  if (strict && driftedRows > 0) {
    process.exit(1);
  }
}

main();
