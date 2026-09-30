// Shared test fixtures. Card and state builders, seat-tuple helpers, full
// hand/match runners. Replaces the per-file copies in engine.test.ts,
// smoke.test.ts, botStrength.test.ts, etc.

import type {
  Card,
  CompletedTrick,
  GameDef,
  HandState,
  Move,
  Play,
  SeatIndex,
  SeatTuple,
  Suit,
} from '../src/core/types.js';
import { applyMove, dealHand, finalizeHand, makeMatch } from '../src/core/engine.js';
import { mulberry32 } from '../src/modules/prng.js';
import type { BotStrategy } from '../src/bots/index.js';
import { chooseMoveForPhase } from '../src/core/botMove.js';

// ─── Card / play helpers ────────────────────────────────────────────────────

export const card = (suit: string, rank: number, idSuffix = ''): Card => ({
  suit: suit as Suit,
  rank,
  id: `${suit}-${rank}${idSuffix}`,
});

export const play = (seat: number, c: Card): Play => ({ seat: seat as SeatIndex, card: c });

// ─── SeatTuple helpers ──────────────────────────────────────────────────────

export const seatTupleOf = <T>(a: T, b: T, c: T, d: T): SeatTuple<T> => [a, b, c, d];

/** Construct a SeatTuple by partial spec; unspecified seats default to `fallback`. */
export const seatsWith = <T>(
  fallback: T,
  partial: Partial<Record<SeatIndex, T>> = {},
): SeatTuple<T> =>
  [
    partial[0] ?? fallback,
    partial[1] ?? fallback,
    partial[2] ?? fallback,
    partial[3] ?? fallback,
  ];

// ─── HandState builders ─────────────────────────────────────────────────────

interface PlayingStateOpts {
  hand: readonly Card[];
  oppHandSizes?: SeatTuple<number>;
  leadSuit?: Suit | null;
  plays?: readonly Play[];
  completedTricks?: number;
  heartsBroken?: boolean;
  trumpSuit?: Suit | null;
  currentPlayer?: SeatIndex;
}

/**
 * Construct a HandState in `playing` phase with seat 0 holding `hand` and the
 * other seats holding placeholder (null) cards. Use for unit tests of legal
 * moves, bot decisions, etc. — NOT for engine-driven tests, which should
 * start from `dealHand`.
 */
export function playingState(opts: PlayingStateOpts): HandState {
  const oppSizes = opts.oppHandSizes ?? ([0, 0, 0, 0] as SeatTuple<number>);
  return {
    handNumber: 1,
    dealer: 0 as SeatIndex,
    hands: [
      opts.hand,
      Array(oppSizes[1]).fill(null) as unknown as readonly Card[],
      Array(oppSizes[2]).fill(null) as unknown as readonly Card[],
      Array(oppSizes[3]).fill(null) as unknown as readonly Card[],
    ],
    wonCards: [[], [], [], []],
    trump: { suit: opts.trumpSuit ?? null, ineligible: null },
    breakStatus: { heartsBroken: opts.heartsBroken ?? false },
    completedTricks: Array.from({ length: opts.completedTricks ?? 0 }, (_, i): CompletedTrick => ({
      plays: [{ seat: 0 as SeatIndex, card: card('clubs', 2, `-prev${i}`) }],
      leadSuit: 'clubs',
      trumpSuit: null,
      winner: 0 as SeatIndex,
    })),
    bids: [null, null, null, null],
    phase: {
      kind: 'playing',
      trick: { leadSuit: opts.leadSuit ?? null, plays: opts.plays ?? [] },
      currentPlayer: opts.currentPlayer ?? (0 as SeatIndex),
      tricksPlayed: opts.completedTricks ?? 0,
    },
  };
}

/**
 * Construct a HandState in `scoring` phase from per-seat wonCards. Used by
 * scoring-stage tests that need to drive a pipeline directly without playing
 * out a hand.
 */
export function scoringState(
  wonCards: SeatTuple<readonly Card[]>,
  bids: SeatTuple<number | null> = [null, null, null, null],
): HandState {
  return {
    handNumber: 1,
    dealer: 0 as SeatIndex,
    hands: [[], [], [], []],
    wonCards,
    trump: { suit: null, ineligible: null },
    breakStatus: {},
    completedTricks: [],
    bids,
    phase: {
      kind: 'scoring',
      result: {
        handScores: [0, 0, 0, 0],
        raw: [0, 0, 0, 0],
        floored: [false, false, false, false],
        breakdown: [{}, {}, {}, {}],
      },
    },
  };
}

// ─── Hand / match runners ───────────────────────────────────────────────────

// Per-hand PRNG cache, keyed by (seed, phase, seat). `mulberry32(seed + seat)`
// reset on every nextMove call would give the same first value every turn —
// `randomBot.chooseCard` would degenerate to a deterministic function of
// (seed, seat, legalLen). The cache lets the PRNG state advance across calls
// within a hand so Random's picks are actually random.
const _rngCache = new Map<string, ReturnType<typeof mulberry32>>();
function _rng(seed: number, phase: 'bid' | 'pass' | 'play', seat: SeatIndex): ReturnType<typeof mulberry32> {
  const key = `${seed}:${phase}:${seat}`;
  let r = _rngCache.get(key);
  if (!r) {
    const offset = phase === 'bid' ? 0 : phase === 'pass' ? 100 : 1000;
    r = mulberry32(seed + offset + seat);
    _rngCache.set(key, r);
  }
  return r;
}
/** Reset PRNG cache — call between independent runs. */
export function resetNextMoveRngs(): void {
  _rngCache.clear();
}

/** Pick the move the given bot would make at the current phase. */
export function nextMove(
  def: GameDef,
  bots: readonly BotStrategy[],
  state: HandState,
  seed: number,
): Move {
  // Each phase draws from its own per-seat stream (the auction shares the
  // bidding one); the shared driver (C4) makes the decision.
  const [seat, stream] = ((): [SeatIndex, 'bid' | 'pass' | 'play'] => {
    switch (state.phase.kind) {
      case 'bidding':
        return [state.phase.bidder, 'bid'];
      case 'auction':
        return [state.phase.toCall, 'bid'];
      case 'trumpSelection':
        return [state.phase.toAct, 'bid'];
      case 'passing':
        return [state.phase.pass.selections.findIndex((s) => s === null) as SeatIndex, 'pass'];
      case 'playing':
        return [state.phase.currentPlayer, 'play'];
      case 'scoring':
        throw new Error('cannot move in scoring');
    }
  })();
  const move = chooseMoveForPhase(bots[seat]!, { state, def, seat, rng: _rng(seed, stream, seat) });
  if (move === null) throw new Error('cannot move in scoring');
  return move;
}

/** Play one full hand. Returns the terminal state (phase: 'scoring'). */
export function playHand(
  def: GameDef,
  bots: readonly BotStrategy[] | BotStrategy,
  seed: number,
): HandState {
  const botsArr: readonly BotStrategy[] = Array.isArray(bots) ? bots : [bots, bots, bots, bots];
  // Fresh PRNG pool per hand so a sequence of playHand calls (e.g. inside
  // playMatch) doesn't share Random state across hands.
  resetNextMoveRngs();
  const rng = mulberry32(seed);
  let state = dealHand(def, makeMatch(def), rng);
  let safety = 1500;
  while (state.phase.kind !== 'scoring' && safety-- > 0) {
    state = applyMove(def, state, nextMove(def, botsArr, state, seed));
  }
  if (safety <= 0) throw new Error(`playHand: ${def.id} did not terminate`);
  return state;
}

/** Play a full match. Returns winners (SeatIndex[]) or [] if cap reached. */
export function playMatch(
  def: GameDef,
  bots: readonly BotStrategy[],
  seed: number,
  handCap = 200,
): SeatIndex[] {
  return playMatchResult(def, bots, seed, handCap).winners;
}

/** Outcome of a match: whether the target was reached, the winners, and final scores. */
export interface MatchResult {
  /** True if some seat hit the target; false if the hand cap was reached first. */
  readonly decided: boolean;
  /** Target winners (empty when undecided at the cap). */
  readonly winners: SeatIndex[];
  /** Final cumulative scores at match end (whether by target or cap). */
  readonly scores: SeatTuple<number>;
  readonly hands: number;
}

/** Play a match to the target OR the hand cap, reporting the final scores either way. */
export function playMatchResult(
  def: GameDef,
  bots: readonly BotStrategy[],
  seed: number,
  handCap = 200,
): MatchResult {
  let match = makeMatch(def);
  let handCount = 0;
  while (match.winners === null && handCount < handCap) {
    const state = playHand(def, bots, seed + handCount * 7);
    match = finalizeHand(def, state, match);
    handCount++;
  }
  return {
    decided: match.winners !== null,
    winners: match.winners ? [...match.winners] : [],
    scores: match.cumulativeScores,
    hands: handCount,
  };
}

/** Win-share for seat 0 across N matches (with shared credit on ties). */
export function winShare(
  def: GameDef,
  seatZero: BotStrategy,
  others: BotStrategy,
  matches: number,
  seed: number,
): number {
  const bots: readonly BotStrategy[] = [seatZero, others, others, others];
  let credit = 0;
  for (let i = 0; i < matches; i++) {
    const winners = playMatch(def, bots, seed + i * 1009);
    if (winners.length === 0) continue;
    if (winners.includes(0 as SeatIndex)) credit += 1 / winners.length;
  }
  return credit / matches;
}

/**
 * Partnership win share: seats 0 and 2 play `team`, seats 1 and 3 play `others`;
 * the fraction of matches won by team 0 (a tie splits credit). For partnership
 * games, where `winShare`'s lone seat-0 bot is half a team.
 */
export function teamWinShare(
  def: GameDef,
  team: BotStrategy,
  others: BotStrategy,
  matches: number,
  seed: number,
): number {
  const bots: readonly BotStrategy[] = [team, others, team, others];
  let credit = 0;
  for (let i = 0; i < matches; i++) {
    const winners = playMatch(def, bots, seed + i * 1009);
    if (winners.length === 0) continue;
    const ours = winners.filter((s) => s === 0 || s === 2).length;
    credit += ours / winners.length;
  }
  return credit / matches;
}

/**
 * Score-lead share for seat 0: the fraction of matches in which seat 0 holds the
 * LEADING cumulative score at match end (best = lowest for lowScoreWins games,
 * highest otherwise), whether or not the target was reached. Unlike winShare,
 * this is a meaningful skill signal even for games whose target the bots rarely
 * reach (Wizard's negative-score model), where winShare degenerates to noise.
 * Ties split credit. Also reports how many of the matches actually terminated.
 */
export function scoreLeadShare(
  def: GameDef,
  seatZero: BotStrategy,
  others: BotStrategy,
  matches: number,
  seed: number,
): { share: number; decided: number } {
  const bots: readonly BotStrategy[] = [seatZero, others, others, others];
  let credit = 0;
  let decided = 0;
  for (let i = 0; i < matches; i++) {
    const { scores, decided: d } = playMatchResult(def, bots, seed + i * 1009);
    if (d) decided++;
    const best = def.lowScoreWins ? Math.min(...scores) : Math.max(...scores);
    const leaders = ([0, 1, 2, 3] as SeatIndex[]).filter((s) => scores[s] === best);
    if (leaders.includes(0 as SeatIndex)) credit += 1 / leaders.length;
  }
  return { share: credit / matches, decided };
}
