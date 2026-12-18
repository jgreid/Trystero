// The one headless game loop: whose turn it is, ask that seat's bot, apply.
//
// Before this module the loop existed five times (bench/empirical-ladder.ts,
// tests/fixtures.ts, src/ui/data/tournament.ts and several tests), each with
// its own idea of the RNG streams and of the match around a hand — and the
// match-level copies dealt every hand as hand 1 of a fresh match, so the
// dealer never rotated, Hearts always passed left and Diminishing Whist only
// ever played 7 cards (ROADMAP 7, "tournament harness realism"). Everything
// headless that plays bots against each other — tests, the bench, the in-app
// tournament, the playtest lab and the bot arena — goes through here.
//
// Pure and seeded: no Math.random, no clocks. A run is a function of its
// seeds, so every caller reproduces exactly.

import { applyMove, dealHand, finalizeHand, makeMatch } from '../core/engine.js';
import { fieldResult, fieldSeed, fieldSizeOf, playReferenceField } from '../core/reference.js';
import { fieldLineup } from '../bots/fieldStyles.js';
import { chooseMoveForPhase } from '../core/botMove.js';
import type { GameDef, HandState, MatchState, Move, PRNG, ReferenceResult, SeatIndex, SeatTuple } from '../core/types.js';
import { mulberry32 } from '../modules/prng.js';
import type { BotStrategy } from '../bots/types.js';

/** The three per-seat random streams a bot draws from: bidding-like calls, passing, card play. */
export type RngStream = 'bid' | 'pass' | 'play';

/** Whose decision it is, and which of that seat's streams the decision draws from. */
export function actorOf(state: HandState): { readonly seat: SeatIndex; readonly stream: RngStream } {
  switch (state.phase.kind) {
    case 'bidding':
      return { seat: state.phase.bidder, stream: 'bid' };
    case 'auction':
      return { seat: state.phase.toCall, stream: 'bid' };
    case 'trumpSelection':
      return { seat: state.phase.toAct, stream: 'bid' };
    case 'passing':
      return { seat: state.phase.pass.selections.findIndex((s) => s === null) as SeatIndex, stream: 'pass' };
    case 'briefing':
      return { seat: state.phase.toAct, stream: 'bid' };
    case 'playing':
      return { seat: state.phase.currentPlayer, stream: 'play' };
    case 'scoring':
      throw new Error('actorOf: nobody moves in the scoring phase');
  }
}

/** A source of the PRNG a seat should draw from for a stream. */
export type RngSource = (seat: SeatIndex, stream: RngStream) => PRNG;

/**
 * The standard per-hand pool: one PRNG per (stream, seat), seeded
 * `seed + {bid: 0, pass: 100, play: 1000} + seat`, each advancing across the
 * hand. This is the convention the bench and the test fixtures have used
 * since the drivers were unified (V3_HARDENING_PLAN C4); keeping it keeps
 * every recorded baseline and golden trajectory bit-for-bit.
 */
export function standardRngPool(seed: number): RngSource {
  const pool = new Map<string, PRNG>();
  const offset: Record<RngStream, number> = { bid: 0, pass: 100, play: 1000 };
  return (seat, stream) => {
    const key = `${stream}:${seat}`;
    let r = pool.get(key);
    if (!r) {
      r = mulberry32(seed + offset[stream] + seat);
      pool.set(key, r);
    }
    return r;
  };
}

/** The move `bots[seat]` makes now. Throws in the scoring phase. */
export function botMove(
  def: GameDef,
  bots: readonly BotStrategy[],
  state: HandState,
  rng: RngSource,
  options: { readonly deterministic?: boolean } = {},
): Move {
  const { seat, stream } = actorOf(state);
  const bot = bots[seat];
  if (!bot) throw new Error(`botMove: no bot for seat ${seat}`);
  const move = chooseMoveForPhase(bot, {
    state,
    def,
    seat,
    rng: rng(seat, stream),
    ...(options.deterministic ? { deterministic: true } : {}),
  });
  if (move === null) throw new Error('botMove: nobody moves in the scoring phase');
  return move;
}

/** Step cap per hand: Bridge's longest auction plus 52 plays fits many times over. */
const HAND_SAFETY_CAP = 1500;

/**
 * The other table's lineup (Bridge teams): each seat gets the bot of the seat
 * after it, so each pair sits the other direction there, as in a teams match.
 * A lineup [A, B, A, B] becomes [B, A, B, A]; a lone candidate [C, F, F, F]
 * plays the other table as East, [F, F, F, C].
 */
export const otherTableLineup = (bots: readonly BotStrategy[]): readonly BotStrategy[] => [
  bots[1]!,
  bots[2]!,
  bots[3]!,
  bots[0]!,
];

/**
 * `state` with the other table's result attached, for a def that compares
 * against one (`GameDef.referenceTable`); unchanged otherwise or when it is
 * already attached. The other table's random choices come from the deal
 * (`referenceSeed`), never from the caller's RNG, so attaching it moves no
 * existing trajectory.
 */
export function withOtherTable(def: GameDef, bots: readonly BotStrategy[], state: HandState): HandState {
  if (!def.referenceTable || state.reference !== undefined) return state;
  return { ...state, reference: otherTableResult(def, otherTableLineup(bots), state) };
}

/**
 * The other tables' result for the freshly dealt `dealt`, played by `lineup`
 * as seated (no rotation). A def with a field (`referenceTable.fieldSize`)
 * plays every table: table `k` with its own bidding styles (`fieldLineup`)
 * on the standard RNG pool seeded from the deal and `k` (`fieldSeed`), so
 * every driver plays the same field for the same deal. Table 0 is the one
 * table a def without a field plays, unchanged.
 */
export function otherTableResult(def: GameDef, lineup: readonly BotStrategy[], dealt: HandState): ReferenceResult {
  return playReferenceField(def, dealt, fieldSizeOf(def), (k) => {
    const bots = fieldLineup(lineup, k);
    const rng = standardRngPool(fieldSeed(dealt, k));
    // Deterministic: everyone scored against this field must get the same one.
    return (refDef, s) => botMove(refDef, bots, s, rng, { deterministic: true });
  });
}

/**
 * A daily hand's field (Hearts, Spades): the freshly dealt `dealt` played once
 * per entry of `chairs`, that bot in seat 0 and `lineup` in the other seats,
 * each table on its own seed from the deal (`fieldSeed`), so everyone scored
 * against the field gets the same one. The def's own scoring, no other table.
 */
export function chairFieldResult(def: GameDef, lineup: readonly BotStrategy[], chairs: readonly BotStrategy[], dealt: HandState): ReferenceResult {
  return fieldResult(
    chairs.map((chair, k) => {
      const bots = [chair, ...lineup.slice(1)];
      const rng = standardRngPool(fieldSeed(dealt, k));
      let s = dealt;
      let safety = HAND_SAFETY_CAP;
      while (s.phase.kind !== 'scoring' && safety-- > 0) s = applyMove(def, s, botMove(def, bots, s, rng, { deterministic: true }));
      if (s.phase.kind !== 'scoring') throw new Error(`chairFieldResult: ${def.id} hand did not terminate`);
      return { handScores: s.phase.result.handScores, label: chair.id };
    }),
  );
}

/** Play `state` to the scoring phase with `bots` (attaching the other table first, if the def has one). Returns the terminal state. */
export function playOut(def: GameDef, bots: readonly BotStrategy[], state: HandState, rng: RngSource): HandState {
  let s = withOtherTable(def, bots, state);
  let safety = HAND_SAFETY_CAP;
  while (s.phase.kind !== 'scoring' && safety-- > 0) {
    s = applyMove(def, s, botMove(def, bots, s, rng));
  }
  if (s.phase.kind !== 'scoring') throw new Error(`playOut: ${def.id} hand did not terminate`);
  return s;
}

/**
 * Deal the hand after `match` (rotating the dealer, advancing the hand number)
 * from `dealSeed` and play it out. The default RNG source is the standard pool
 * on the same seed.
 */
export function playHand(
  def: GameDef,
  bots: readonly BotStrategy[],
  match: MatchState,
  dealSeed: number,
  rng: RngSource = standardRngPool(dealSeed),
): HandState {
  return playOut(def, bots, dealHand(def, match, mulberry32(dealSeed)), rng);
}

/** The outcome of a match played by `playMatch`. */
export interface MatchRun {
  /** True if some seat reached the target; false if the hand cap came first. */
  readonly decided: boolean;
  /** The match winners (empty when undecided at the cap). */
  readonly winners: readonly SeatIndex[];
  /** Cumulative scores when the match ended, by target or by cap. */
  readonly scores: SeatTuple<number>;
  /** Hands played. */
  readonly hands: number;
  /** Every hand's terminal state, in order (only when `keepHands` was set). */
  readonly handStates: readonly HandState[];
  /** The match state after the last hand. */
  readonly match: MatchState;
}

export interface MatchOptions {
  /** Stop after this many hands if nobody has reached the target (default 200). */
  readonly handCap?: number;
  /** Override the game's default target score. */
  readonly targetScore?: number;
  /** Keep every hand's terminal state on the result (for metrics; costs memory). */
  readonly keepHands?: boolean;
  /** The deal seed of hand `h` (0-based); default `seed + h * 7`. */
  readonly dealSeed?: (seed: number, h: number) => number;
  /** House rules to switch on or off for the match (the def's defaults otherwise). */
  readonly houseRules?: Readonly<Record<string, boolean>>;
}

/**
 * Play a whole match the way a table does: the dealer rotates, the hand number
 * advances (Hearts' pass rotation, Diminishing Whist's 7→1 cycle, Bridge's
 * vulnerability), and scores accumulate through `finalizeHand` until the
 * target or the hand cap.
 */
export function playMatch(def: GameDef, bots: readonly BotStrategy[], seed: number, opts: MatchOptions = {}): MatchRun {
  const handCap = opts.handCap ?? 200;
  const dealSeed = opts.dealSeed ?? ((s: number, h: number) => s + h * 7);
  let match = makeMatch(def, {
    ...(opts.targetScore !== undefined ? { targetScore: opts.targetScore } : {}),
    ...(opts.houseRules !== undefined ? { houseRules: opts.houseRules } : {}),
  });
  const handStates: HandState[] = [];
  let hands = 0;
  while (match.winners === null && hands < handCap) {
    const state = playHand(def, bots, match, dealSeed(seed, hands));
    if (opts.keepHands) handStates.push(state);
    match = finalizeHand(def, state, match);
    hands++;
  }
  return {
    decided: match.winners !== null,
    winners: match.winners ? [...match.winners] : [],
    scores: match.cumulativeScores,
    hands,
    handStates,
    match,
  };
}

/**
 * `def` with some house rules' defaults switched (`{ turnedLastTrump: false }`),
 * so every headless caller — the Lab, the Arena, a bench — plays the variant
 * through the ordinary `makeMatch` path. Throws on an id the def does not
 * declare, so a typo cannot silently measure the default game.
 */
export function withHouseRules(def: GameDef, choices: Readonly<Record<string, boolean>>): GameDef {
  const rules = def.houseRules ?? [];
  for (const id of Object.keys(choices)) {
    if (!rules.some((r) => r.id === id)) {
      throw new Error(`withHouseRules: ${def.id} has no house rule "${id}" (has: ${rules.map((r) => r.id).join(', ') || 'none'})`);
    }
  }
  if (Object.keys(choices).length === 0) return def;
  return { ...def, houseRules: rules.map((r) => (Object.hasOwn(choices, r.id) ? { ...r, default: choices[r.id]! } : r)) };
}

/** `--rule=id` (on) and `--rule=id=off` (off) command-line arguments, as `withHouseRules` choices. */
export function houseRuleArgs(args: readonly string[]): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const a of args) {
    if (!a.startsWith('--rule=')) continue;
    const [id, value] = a.slice('--rule='.length).split('=');
    if (!id) continue;
    out[id] = value === undefined || !['off', 'false', '0', 'no'].includes(value);
  }
  return out;
}
