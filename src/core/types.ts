// Core types for the Trystero trick-taking engine.
//
// Design principles:
//   - State is immutable. The engine returns new state; nothing mutates in place.
//     `readonly` is used pervasively so the compiler enforces this.
//   - `HandPhase` is a discriminated union, not a string field. The phase's shape
//     varies with its kind; the type system makes invalid combinations unrepresentable.
//   - `GameDef` (the rules of a specific game) is separate from `MatchState` and
//     `HandState` (runtime). The engine takes a `GameDef` and asks it questions —
//     it never branches on game identity.
//   - Moves are tagged: `bid`, `pass`, `play`. One engine entry point, three shapes.

// ─── Cards ──────────────────────────────────────────────────────────────────

/** Standard suits plus the two specials Wizard introduces (always-win / always-lose). */
export type StandardSuit = 'clubs' | 'diamonds' | 'hearts' | 'spades';
export type SpecialSuit = 'wizard' | 'jester';
export type Suit = StandardSuit | SpecialSuit;

export const STANDARD_SUITS = ['clubs', 'diamonds', 'hearts', 'spades'] as const satisfies readonly StandardSuit[];

export const isStandardSuit = (s: unknown): s is StandardSuit =>
  s === 'clubs' || s === 'diamonds' || s === 'hearts' || s === 'spades';

/** Rank 2–14 for standard cards; 15 for wizards, 0 for jesters. */
export type Rank = number;

/**
 * A card. `id` is a stable identifier within a deck — `${suit}-${index}` for
 * standard cards, `wizard-N` / `jester-N` for specials. Cards are compared by
 * id, never by reference, so determinizations and deep-clones still work.
 */
export interface Card {
  readonly suit: Suit;
  readonly rank: Rank;
  readonly id: string;
}

export const isSpecialCard = (card: Card): boolean =>
  card.suit === 'wizard' || card.suit === 'jester';

/** Per-rank card-point value for scoring (J=11 → 1, plus A→1 in some games). */
export const cardPoints = (rank: Rank): number => (rank === 14 ? 1 : rank);

// ─── Seats ──────────────────────────────────────────────────────────────────

/** Four-handed games; widen to a generic N if/when partnerships demand it. */
export type SeatIndex = 0 | 1 | 2 | 3;
export const SEATS: readonly SeatIndex[] = [0, 1, 2, 3];

/**
 * A fixed-length, per-seat tuple. With `noUncheckedIndexedAccess`,
 * `tuple[seat]` (where seat: SeatIndex) is `T` — not `T | undefined` — because
 * a literal-indexed tuple position is always defined.
 */
export type SeatTuple<T> = readonly [T, T, T, T];

/** Update one seat's value in a SeatTuple. Returns a new tuple; original unchanged. */
export const setSeat = <T>(t: SeatTuple<T>, seat: SeatIndex, val: T): SeatTuple<T> => {
  const r: [T, T, T, T] = [t[0], t[1], t[2], t[3]];
  r[seat] = val;
  return r;
};

/** Map across all four seats. */
export const mapSeats = <T, U>(t: SeatTuple<T>, fn: (val: T, seat: SeatIndex) => U): SeatTuple<U> =>
  [fn(t[0], 0), fn(t[1], 1), fn(t[2], 2), fn(t[3], 3)];

// ─── Trick ──────────────────────────────────────────────────────────────────

export interface Play {
  readonly seat: SeatIndex;
  readonly card: Card;
}

export interface ActiveTrick {
  /**
   * Effective lead suit. When a special is led, this remains 'wizard'/'jester'
   * until a non-special card "fixes" it — see modules/trickWinner.ts.
   */
  readonly leadSuit: Suit | null;
  readonly plays: readonly Play[];
}

export interface CompletedTrick {
  readonly plays: readonly Play[];
  readonly leadSuit: Suit | null;
  readonly trumpSuit: Suit | null;
  readonly winner: SeatIndex;
}

// ─── Trump and break state ──────────────────────────────────────────────────

export interface Trump {
  /** Current trump suit, or null if not yet established (SS pre-break) or absent (Hearts). */
  readonly suit: Suit | null;
  /** Suits that cannot become trump (SS: the first-broken suit). */
  readonly ineligible: Suit | null;
  /** For games that flip a trump card (Whist, Oh Hell, Wizard). UI-visible. */
  readonly flippedCard?: Card;
}

/** Game-specific "what's been broken" state. Schema is per-game (see BreakStatus). */
export interface BreakStatus {
  /** SS: first off-suit play position; null until it happens. */
  readonly firstBrokenAt?: string | null;
  /** SS: second off-suit play position (becomes trump). */
  readonly secondBrokenAt?: string | null;
  /** Hearts: has a heart been played off-suit yet? */
  readonly heartsBroken?: boolean;
  /** Spades: has a spade been played off-suit yet? Mirrors heartsBroken. */
  readonly spadesBroken?: boolean;
}

// ─── Bids and passes ────────────────────────────────────────────────────────

/** Bid = exact number of tricks claimed; null = not yet bid. */
export type Bid = number;
export type BidsState = SeatTuple<Bid | null>;

export type PassDirection = 'left' | 'right' | 'across' | 'none';

export interface PassingState {
  readonly direction: PassDirection;
  /** Each seat's selection, or null if they haven't selected yet. */
  readonly selections: SeatTuple<readonly Card[] | null>;
}

// ─── Hand phase (discriminated union) ───────────────────────────────────────

export type HandPhase =
  | { readonly kind: 'bidding'; readonly bidder: SeatIndex; readonly bids: BidsState; readonly hookForbidden: Bid | null }
  | { readonly kind: 'passing'; readonly pass: PassingState }
  | { readonly kind: 'playing'; readonly trick: ActiveTrick; readonly currentPlayer: SeatIndex; readonly tricksPlayed: number }
  | { readonly kind: 'scoring'; readonly result: HandScoreResult };

export type HandPhaseKind = HandPhase['kind'];

// ─── Hand state ─────────────────────────────────────────────────────────────

export interface HandState {
  readonly handNumber: number;
  readonly dealer: SeatIndex;
  /** Cards still in each seat's hand. */
  readonly hands: SeatTuple<readonly Card[]>;
  /** Cards each seat has won from completed tricks. */
  readonly wonCards: SeatTuple<readonly Card[]>;
  readonly trump: Trump;
  readonly breakStatus: BreakStatus;
  readonly completedTricks: readonly CompletedTrick[];
  readonly bids: BidsState;
  readonly phase: HandPhase;
}

// ─── Match state ────────────────────────────────────────────────────────────

export interface MatchState {
  readonly defId: string;
  readonly targetScore: number;
  readonly cumulativeScores: SeatTuple<number>;
  readonly handNumber: number;
  readonly dealer: SeatIndex;
  readonly winners: readonly SeatIndex[] | null;
}

// ─── Moves ──────────────────────────────────────────────────────────────────

export type Move =
  | { readonly kind: 'bid'; readonly seat: SeatIndex; readonly bid: Bid }
  | { readonly kind: 'passSelect'; readonly seat: SeatIndex; readonly cards: readonly Card[] }
  | { readonly kind: 'play'; readonly seat: SeatIndex; readonly card: Card };

// ─── Score results ──────────────────────────────────────────────────────────

export interface HandScoreResult {
  readonly handScores: SeatTuple<number>;
  readonly raw: SeatTuple<number>;
  readonly floored: SeatTuple<boolean>;
  readonly breakdown: SeatTuple<Record<string, unknown>>;
  /** Hearts: who shot the moon (if anyone). */
  readonly shotTheMoon?: SeatIndex;
}

// ─── Game definition ────────────────────────────────────────────────────────

import type { DeckConfig } from '../modules/deck.js';
import type { LegalMoveRule } from '../modules/legalMoves.js';
import type { ScoringPipeline } from '../modules/scoring.js';
import type { TacticianStyle } from '../bots/styles.js';

export interface DealContext {
  readonly deck: readonly Card[];
  readonly hands: SeatTuple<readonly Card[]>;
  readonly dealer: SeatIndex;
  readonly handSize: number;
  readonly handNumber: number;
}

export interface InitialHandState {
  readonly trump: Trump;
  readonly breakStatus: BreakStatus;
  readonly bids: BidsState;
  readonly phase: HandPhase;
}

export interface OnCardPlayedContext {
  readonly trump: Trump;
  readonly breakStatus: BreakStatus;
  readonly handNumber: number;
  readonly plays: readonly Play[];
  readonly leadSuit: Suit | null;
  readonly card: Card;
}

export interface OnCardPlayedResult {
  readonly trump: Trump;
  readonly breakStatus: BreakStatus;
  readonly trumpJustSet: boolean;
}

export interface FirstLeaderContext {
  readonly hands: SeatTuple<readonly Card[]>;
  readonly dealer: SeatIndex;
}

export type BiddingProtocol = {
  /** Whose bid comes first when bidding opens. */
  readonly firstBidder: (ctx: { dealer: SeatIndex }) => SeatIndex;
  /** Optional "hook" — dealer can't bid such that bids sum to handSize (Oh Hell). */
  readonly hookRule: boolean;
  /** Maximum legal bid. Typically handSize. */
  readonly maxBid: (handSize: number) => number;
  /**
   * Pure scoring shortcut: given (tricks taken, bid placed), return the per-hand
   * payoff. Used by the MC bid optimizer to evaluate candidate bids without
   * re-running the whole scoring pipeline. Mirrors the math in ohHellBidPayoff
   * / wizardBidPayoff.
   */
  readonly payoff: (tricks: number, bid: number) => number;
};

export interface PassingProtocol {
  readonly passSize: number;
  readonly direction: (handNumber: number) => PassDirection;
}

/**
 * The full declarative definition of a game. The engine consults a GameDef
 * and never branches on game identity. Adding a game = writing a GameDef.
 */
export interface GameDef {
  readonly id: string;
  readonly name: string;
  readonly short: string;

  readonly deck: DeckConfig;
  /**
   * Cards per seat for the given hand number. Most games return a constant
   * (e.g. always 13 for Whist). Diminishing-hand games (Knockout Whist)
   * return a decreasing sequence. Callers should treat this as the
   * authoritative source — never assume a particular hand size.
   */
  readonly handSize: (handNumber: number) => number;
  readonly handsPerSeat: 4;

  readonly phaseSequence: readonly HandPhaseKind[];
  readonly bidding?: BiddingProtocol;
  readonly passing?: PassingProtocol;

  readonly initialHandState: (ctx: DealContext) => InitialHandState;
  readonly legalMoves: LegalMoveRule;
  readonly onCardPlayed: (ctx: OnCardPlayedContext) => OnCardPlayedResult;
  readonly firstLeader: (ctx: FirstLeaderContext) => SeatIndex;

  readonly scoring: ScoringPipeline;

  readonly defaultTargetScore: number;
  readonly targetScorePresets: readonly number[];

  /** Match winner: lowest cumulative score (Hearts) or highest. */
  readonly lowScoreWins: boolean;

  /** Bot-specific hints. Currently only Strategist (MCTS) and Tactician read these. */
  readonly botHints: BotHints;

  readonly rulesText: string;
}

/**
 * Per-game bot hints. The engine doesn't consume these — only bots do.
 * Grouped so the def's main interface stays focused on rules; new bots
 * that need new hints can extend this without bloating GameDef.
 */
export interface BotHints {
  /**
   * MCTS reward normalization. UCB1 divides per-child mean by this to keep
   * the exploit term in [0,1]. For lowScoreWins games this is the maximum
   * possible avoided-points (e.g. Hearts = 26). For negative-payoff games
   * (Wizard), this is the *span*: maxPositive − minNegative + the shift.
   * If omitted, computed at validation time as `maxPositivePayoff +
   * negativeScoreShift`.
   */
  readonly mctsRewardScale: number;
  /**
   * Shift added to raw scores before UCB1 normalization so the range starts
   * at 0. Required for games where scores can go negative (Wizard).
   */
  readonly negativeScoreShift: number;
  /** Selects the right Tactician archetype for this game (see bots/styles.ts). */
  readonly tacticianStyle: TacticianStyle;
}

// ─── PRNG ───────────────────────────────────────────────────────────────────

/** A seedable PRNG. See modules/prng.ts. */
export interface PRNG {
  /** Returns a float in [0, 1). */
  next(): number;
  /** Returns an integer in [0, n). */
  nextInt(n: number): number;
}

// ─── Errors ─────────────────────────────────────────────────────────────────

export class InvalidMoveError extends Error {
  constructor(message: string, public readonly move: Move) {
    super(message);
    this.name = 'InvalidMoveError';
  }
}
