// Tournament harness. Drives N hands of a given GameDef with given seat
// strategies and reports per-hand results. Designed for batched (no React
// state per hand) execution at speed.
//
// Port of the Stage 1 artifact batched run logic.

import { finalizeHand, makeMatch } from '../../core/engine.js';
import type { GameDef, MatchState, Partnerships, SeatIndex } from '../../core/types.js';
import { playingSeats } from '../../core/types.js';
import { prepareBots, type BotStrategy } from '../../bots/types.js';
import { BOTS } from '../../bots/index.js';
import { playHand as runHand } from '../../sim/runner.js';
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

/**
 * Play the next hand of `match` (dealer rotated, hand number advanced) and
 * return its result plus the match after it — a fresh match once one is won,
 * so a long run is a sequence of real matches.
 *
 * Until 2026-12-04 every tournament hand was dealt as hand 1 of a fresh match:
 * the dealer was always seat 0, Hearts always passed left and Diminishing
 * Whist only ever dealt 7 cards (GAME_RULES_AUDIT note 31, ROADMAP 7). The
 * stats stay per hand; the hands are now the ones a table actually plays.
 */
function playNextHand(
  def: GameDef,
  bots: readonly BotStrategy[],
  match: MatchState,
  seed: number,
  handNumber: number,
): { readonly result: HandResult; readonly match: MatchState } {
  // The shared runner's standard pool: persistent per-(stream, seat) PRNGs for
  // the whole hand, never rebuilt per decision (a rebuilt PRNG replays the same
  // draw every move and correlates a bot's decisions within a hand).
  const state = runHand(def, bots, match, seed);
  if (state.phase.kind !== 'scoring') {
    throw new Error(`tournament: ${def.id} hand did not terminate`);
  }
  const scores = state.phase.result.handScores;
  const winners = winnersOf(scores, def.lowScoreWins, def.partnerships, playingSeats(def));
  const after = finalizeHand(def, state, match);
  return {
    result: {
      handNumber,
      scores: [...scores] as unknown as readonly [number, number, number, number],
      winner: winners.length === 1 ? winners[0]! : null,
      winners,
    },
    match: after.winners === null ? after : makeMatch(def),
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
  inPlay: readonly SeatIndex[] = [0, 1, 2, 3],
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

  // A three-player game's empty chair scores 0 and must not win a hand.
  const live = inPlay.map((s) => scores[s]);
  const target = lowScoreWins ? Math.min(...live) : Math.max(...live);
  const seats: SeatIndex[] = [];
  for (const s of inPlay) if (scores[s] === target) seats.push(s);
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
  let match = makeMatch(opts.def);
  for (let i = 0; i < opts.target; i++) {
    const next = playNextHand(opts.def, bots, match, seed + i, i + 1);
    results.push(next.result);
    match = next.match;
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
  let match = makeMatch(opts.def);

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
        const next = playNextHand(opts.def, bots, match, seed + results.length, results.length + 1);
        results.push(next.result);
        match = next.match;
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

export function statsFor(
  history: readonly HandResult[],
  lowScoreWins: boolean,
  inPlay: readonly SeatIndex[] = [0, 1, 2, 3],
): TournamentStats {
  const N = history.length;
  // As many chairs as the hands were scored for (four, or a table of five or six).
  const chairs = Math.max(4, ...history.map((h) => h.scores.length));
  type Four = [number, number, number, number];
  const filled = (v: number) => Array.from({ length: chairs }, () => v) as Four;
  const all = Array.from({ length: chairs }, (_, i) => i as SeatIndex);
  const wins = filled(0);
  const sharedBest = filled(0);
  const sharedWorst = filled(0);
  const totals = filled(0);
  const maxes = filled(-Infinity);
  const zeros = filled(0);
  const cur = filled(0);
  const longest = filled(0);
  const allScores: number[][] = all.map(() => []);
  let tiedHands = 0;

  for (const h of history) {
    for (const i of all) {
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
    const lo = Math.min(...inPlay.map((i) => h.scores[i]));
    const hi = Math.max(...inPlay.map((i) => h.scores[i]));
    const bestVal = lowScoreWins ? lo : hi;
    const worstVal = lowScoreWins ? hi : lo;
    for (const i of inPlay) {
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
