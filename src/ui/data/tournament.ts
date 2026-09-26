// Tournament harness. Drives N hands of a given GameDef with given seat
// strategies and reports per-hand results. Designed for batched (no React
// state per hand) execution at speed.
//
// Port of artifact/trystero.jsx:6700-7400 batched run logic.

import { applyMove, dealHand, makeMatch } from '../../core/engine.js';
import type {
  GameDef,
  HandState,
  Move,
  Partnerships,
  PRNG,
  SeatIndex,
} from '../../core/types.js';
import { mulberry32 } from '../../modules/prng.js';
import { prepareBots, type BotContext, type BotStrategy } from '../../bots/types.js';
import { BOTS, randomCall } from '../../bots/index.js';
import type { SeatStrategyId } from './persistence.js';

export interface HandResult {
  readonly handNumber: number;
  /** Per-seat hand score. */
  readonly scores: readonly [number, number, number, number];
  /**
   * Strict winner seat (null if tied, OR if a partnership won — a single seat
   * can't represent a pair). Kept for free-for-all consumers; partnership-aware
   * code should read `winners`.
   */
  readonly winner: SeatIndex | null;
  /**
   * The winning seat(s): one seat for a free-for-all win, BOTH partners for a
   * partnership win, empty on a tie. This is the partnership-correct field —
   * without it, partnership games (Spades, Bridge) report every hand as a tie
   * because partners share the top score.
   */
  readonly winners: readonly SeatIndex[];
}

export interface TournamentStats {
  readonly N: number;
  /** Strict-credit wins (only when one seat is uniquely best). */
  readonly wins: readonly [number, number, number, number];
  /** Shared-credit best (ties at best score count). */
  readonly sharedBest: readonly [number, number, number, number];
  /** Shared-credit worst (ties at worst score count). */
  readonly sharedWorst: readonly [number, number, number, number];
  readonly means: readonly [number, number, number, number];
  readonly medians: readonly [number, number, number, number];
  readonly maxes: readonly [number, number, number, number];
  /** Hands where seat scored 0. */
  readonly zeros: readonly [number, number, number, number];
  /** Longest consecutive-win streak. */
  readonly longest: readonly [number, number, number, number];
  /** Hands with no unique strict winner. */
  readonly tiedHands: number;
}

/**
 * Resolve a seat-strategy id to its bot. 'human' is invalid in batched
 * tournaments (no UI in the loop); the caller is expected to swap any human
 * seat to the Tactician default before invoking.
 */
function resolveBots(
  seats: readonly [SeatStrategyId, SeatStrategyId, SeatStrategyId, SeatStrategyId],
): readonly [BotStrategy, BotStrategy, BotStrategy, BotStrategy] {
  return seats.map((id) => {
    if (id === 'human') return BOTS.tactician!;
    const bot = BOTS[id];
    if (!bot) throw new Error(`tournament: no bot for "${id}"`);
    return bot;
  }) as unknown as readonly [BotStrategy, BotStrategy, BotStrategy, BotStrategy];
}

function nextMove(
  def: GameDef,
  bots: readonly BotStrategy[],
  state: HandState,
  rngs: readonly PRNG[],
): Move {
  switch (state.phase.kind) {
    case 'bidding': {
      const seat = state.phase.bidder;
      const bot = bots[seat]!;
      const ctx: BotContext = { state, def, seat, rng: rngs[seat]! };
      return { kind: 'bid', seat, bid: bot.chooseBid ? bot.chooseBid(ctx) : 0 };
    }
    case 'auction': {
      const seat = state.phase.toCall;
      const bot = bots[seat]!;
      const ctx: BotContext = { state, def, seat, rng: rngs[seat]! };
      return { kind: 'call', seat, call: bot.chooseCall ? bot.chooseCall(ctx) : randomCall(ctx) };
    }
    case 'passing': {
      const next = state.phase.pass.selections.findIndex((s) => s === null);
      const seat = next as SeatIndex;
      const bot = bots[seat]!;
      const ctx: BotContext = { state, def, seat, rng: rngs[seat]! };
      const cards = bot.choosePass
        ? bot.choosePass(ctx)
        : state.hands[seat].slice(0, def.passing?.passSize ?? 0);
      return { kind: 'passSelect', seat, cards };
    }
    case 'playing': {
      const seat = state.phase.currentPlayer;
      const bot = bots[seat]!;
      const ctx: BotContext = { state, def, seat, rng: rngs[seat]! };
      return { kind: 'play', seat, card: bot.chooseCard(ctx) };
    }
    case 'scoring':
      throw new Error('nextMove: scoring phase has no move');
  }
}

function playOneHand(
  def: GameDef,
  bots: readonly BotStrategy[],
  seed: number,
  handNumber: number,
): HandResult {
  // Every tournament hand is dealt as hand #1 of a FRESH match (makeMatch →
  // handNumber 0, dealHand → 1). This is a deliberate simplification — the
  // harness measures per-hand bot strength, not full-match play — but it bakes in
  // structure the reader of these stats should know:
  //   - the dealer is always seat 0 (a persistent positional bias),
  //   - Hearts always passes LEFT (direction is a function of handNumber == 1),
  //   - Diminishing Whist only ever plays its 7-card first hand (never 6→1).
  let state = dealHand(def, makeMatch(def), mulberry32(seed));
  // Persistent per-seat RNG streams for the whole hand (mirrors useMatch's
  // botRngs). Rebuilding mulberry32(seed + seat) inside every nextMove call
  // replayed the identical random sequence on each decision — Random's draw
  // became a per-hand constant and the Monte-Carlo bots resampled the same
  // determinized worlds every move, correlating decisions within a hand and
  // biasing the strength comparisons the tournament exists to make.
  const rngs = ([0, 1, 2, 3] as const).map((s) => mulberry32(seed + 1000 + s));
  let safety = 1500;
  while (state.phase.kind !== 'scoring' && safety-- > 0) {
    state = applyMove(def, state, nextMove(def, bots, state, rngs));
  }
  if (state.phase.kind !== 'scoring') {
    throw new Error(`tournament: ${def.id} hand did not terminate`);
  }
  const scores = state.phase.result.handScores;
  const winners = winnersOf(scores, def.lowScoreWins, def.partnerships);
  return {
    handNumber,
    scores: [scores[0], scores[1], scores[2], scores[3]] as const,
    winner: winners.length === 1 ? winners[0]! : null,
    winners,
  };
}

/**
 * The winning seat(s) of a hand. Free-for-all: the uniquely best seat, or none
 * on a tie. Partnership: the uniquely best partnership's BOTH seats (partners
 * share the top score, so a per-seat strict winner never exists), or none when
 * the two partnerships tie.
 */
function winnersOf(
  scores: readonly [number, number, number, number],
  lowScoreWins: boolean,
  partnerships?: Partnerships,
): readonly SeatIndex[] {
  const better = (a: number, b: number) => (lowScoreWins ? a < b : a > b);

  if (partnerships) {
    const [pa, pb] = partnerships;
    const aScore = scores[pa[0]];
    const bScore = scores[pb[0]];
    if (better(aScore, bScore)) return pa;
    if (better(bScore, aScore)) return pb;
    return []; // partnerships tied
  }

  const target = lowScoreWins ? Math.min(...scores) : Math.max(...scores);
  const seats: SeatIndex[] = [];
  for (const s of [0, 1, 2, 3] as const) if (scores[s] === target) seats.push(s);
  return seats.length === 1 ? seats : [];
}

// ─── Sync (small N) and async-chunked (large N) drivers ─────────────────────

export interface RunOptions {
  readonly def: GameDef;
  readonly seats: readonly [SeatStrategyId, SeatStrategyId, SeatStrategyId, SeatStrategyId];
  readonly target: number;
  /** Starting seed (incremented per hand). */
  readonly seed?: number;
}

/**
 * Synchronous run — finishes in one tick. Use for N ≤ 50 or for non-UI
 * contexts. Returns the full result array. It cannot wait for a lazily loaded
 * bot engine: await `prepareBots` first, or such a bot plays its fallback.
 */
export function runTournamentSync(opts: RunOptions): HandResult[] {
  const bots = resolveBots(opts.seats);
  const seed = opts.seed ?? Date.now() & 0x7fffffff;
  const results: HandResult[] = [];
  for (let i = 0; i < opts.target; i++) {
    results.push(playOneHand(opts.def, bots, seed + i, i + 1));
  }
  return results;
}

export interface AsyncRunHandle {
  /** Abort signal — call to stop the run. */
  abort(): void;
  /** Promise that resolves with the partial-or-full results. */
  readonly done: Promise<HandResult[]>;
}

/**
 * Async chunked run — yields to the event loop every CHUNK hands so the UI
 * can paint progress and stop signals can be observed. Use for N > 50.
 */
export function runTournamentChunked(
  opts: RunOptions,
  onProgress: (completed: number, total: number) => void,
  chunk = 25,
): AsyncRunHandle {
  let aborted = false;
  const bots = resolveBots(opts.seats);
  const seed = opts.seed ?? Date.now() & 0x7fffffff;
  const results: HandResult[] = [];

  const done = new Promise<HandResult[]>((resolve) => {
    // Load any lazy bot engine first (the Strategist's Bridge play) so the
    // run is played at full strength; `prepareBots` never rejects.
    void prepareBots(bots, opts.def).then(runNextChunk);
    function runNextChunk() {
      if (aborted) {
        resolve(results);
        return;
      }
      const remaining = opts.target - results.length;
      const thisChunk = Math.min(chunk, remaining);
      for (let i = 0; i < thisChunk; i++) {
        results.push(playOneHand(opts.def, bots, seed + results.length, results.length + 1));
      }
      onProgress(results.length, opts.target);
      if (results.length < opts.target) {
        // Yield via setTimeout so the UI repaints.
        setTimeout(runNextChunk, 0);
      } else {
        resolve(results);
      }
    }
  });

  return {
    abort: () => {
      aborted = true;
    },
    done,
  };
}

// ─── Stats ─────────────────────────────────────────────────────────────────

export function statsFor(history: readonly HandResult[], lowScoreWins: boolean): TournamentStats {
  const N = history.length;
  const wins: [number, number, number, number] = [0, 0, 0, 0];
  const sharedBest: [number, number, number, number] = [0, 0, 0, 0];
  const sharedWorst: [number, number, number, number] = [0, 0, 0, 0];
  const totals: [number, number, number, number] = [0, 0, 0, 0];
  const maxes: [number, number, number, number] = [-Infinity, -Infinity, -Infinity, -Infinity];
  const zeros: [number, number, number, number] = [0, 0, 0, 0];
  const cur: [number, number, number, number] = [0, 0, 0, 0];
  const longest: [number, number, number, number] = [0, 0, 0, 0];
  const allScores: number[][] = [[], [], [], []];
  let tiedHands = 0;

  for (const h of history) {
    for (const i of [0, 1, 2, 3] as const) {
      totals[i] += h.scores[i];
      if (h.scores[i] > maxes[i]) maxes[i] = h.scores[i];
      if (h.scores[i] === 0) zeros[i]++;
      allScores[i]!.push(h.scores[i]);
      // Partnership-aware: a hand credits every winning seat (both partners on a
      // partnership win), so Spades/Bridge no longer report every hand as a tie.
      if (h.winners.includes(i)) {
        cur[i]++;
        wins[i]++;
        if (cur[i] > longest[i]) longest[i] = cur[i];
      } else {
        cur[i] = 0;
      }
    }
    if (h.winners.length === 0) tiedHands++;
    const lo = Math.min(...h.scores);
    const hi = Math.max(...h.scores);
    const bestVal = lowScoreWins ? lo : hi;
    const worstVal = lowScoreWins ? hi : lo;
    for (const i of [0, 1, 2, 3] as const) {
      if (h.scores[i] === bestVal) sharedBest[i]++;
      if (h.scores[i] === worstVal && bestVal !== worstVal) sharedWorst[i]++;
    }
  }

  const means = totals.map((t) => (N > 0 ? t / N : 0)) as [number, number, number, number];
  const medians = allScores.map((s) => {
    if (s.length === 0) return 0;
    const sorted = [...s].sort((a, b) => a - b);
    const m = sorted.length;
    // Even N: average the two central elements (the true median). Previously this
    // returned the upper-middle element, overstating the median for even samples.
    return m % 2 ? (sorted[(m - 1) / 2] ?? 0) : ((sorted[m / 2 - 1] ?? 0) + (sorted[m / 2] ?? 0)) / 2;
  }) as [number, number, number, number];

  // Replace any -Infinity (no hands) with 0 for display.
  const maxesClean = maxes.map((m) => (m === -Infinity ? 0 : m)) as [number, number, number, number];

  return {
    N,
    wins,
    sharedBest,
    sharedWorst,
    means,
    medians,
    maxes: maxesClean,
    zeros,
    longest,
    tiedHands,
  };
}

/** Stable key for cumulative-history grouping: (gameId | seat-strategies). */
export function cumulativeKey(gameId: string, seats: readonly string[]): string {
  return `${gameId}|${seats.join(',')}`;
}
