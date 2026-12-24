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

/**
 * Standard suits plus the specials: Wizard's two (always-win / always-lose)
 * and Five Hundred's joker. The joker is NOT an `isSpecialCard`: it has no
 * Wizard lead semantics, and a def's `ranking` gives it an effective suit
 * (Five Hundred: the trump suit, or its own suit in no-trumps). The Muted
 * Horn's `horn` is an ordinary fifth suit of four cards (ranks 1 to 4) that is
 * always trump: it follows and wins like any suit, with no special lead rule.
 */
export type StandardSuit = 'clubs' | 'diamonds' | 'hearts' | 'spades';
export type SpecialSuit = 'wizard' | 'jester' | 'joker' | 'horn';
export type Suit = StandardSuit | SpecialSuit;

export const STANDARD_SUITS = ['clubs', 'diamonds', 'hearts', 'spades'] as const satisfies readonly StandardSuit[];

export const isStandardSuit = (s: unknown): s is StandardSuit =>
  s === 'clubs' || s === 'diamonds' || s === 'hearts' || s === 'spades';

/** Rank 2–14 for standard cards; 15 for wizards, 0 for jesters, 15 for the joker. */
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

/** Per-rank card-point value for scoring: aces (rank 14) count 1, every other rank counts its face value. */
export const cardPoints = (rank: Rank): number => (rank === 14 ? 1 : rank);

// ─── Seats ──────────────────────────────────────────────────────────────────

/**
 * A chair at the table. Typed as the four of the standard table, which is what
 * every partnership game and most of the code means by it. A wider table
 * (`GameDef.seatCount` 5 or 6) also uses 4 and 5: those values are minted only
 * by `playingSeats`, `seatAfter` and `fillSeats`, and a `SeatTuple` at such a
 * table is that long at run time. Code shared by every game therefore never
 * writes `% 4`, `[0, 1, 2, 3]` or a four-element literal: it asks these helpers.
 * (Widening the two types honestly is on the ROADMAP.)
 */
export type SeatIndex = 0 | 1 | 2 | 3;
/** The four chairs of the standard table. A game of another size: `playingSeats(def)`. */
export const SEATS: readonly SeatIndex[] = [0, 1, 2, 3];

/**
 * A per-seat tuple, one entry per chair (`chairCount(def)`: four, or five or
 * six at a wider table). With `noUncheckedIndexedAccess`, `tuple[seat]` (where
 * seat: SeatIndex) is `T`, not `T | undefined`.
 */
export type SeatTuple<T> = readonly [T, T, T, T];

/** Players a game seats. */
export type SeatCount = 3 | 4 | 5 | 6;
type Sized = { readonly seatCount?: SeatCount };

const SEAT_LISTS: Readonly<Record<number, readonly SeatIndex[]>> = {
  3: [0, 1, 2],
  4: SEATS,
  5: [0, 1, 2, 3, 4] as unknown as readonly SeatIndex[],
  6: [0, 1, 2, 3, 4, 5] as unknown as readonly SeatIndex[],
};

/**
 * The seats that play a game (`GameDef.seatCount`, default four). Seat 3 of a
 * three-player game is an empty chair; a five- or six-player game has that
 * many chairs.
 */
export const playingSeats = (def: Sized): readonly SeatIndex[] => SEAT_LISTS[def.seatCount ?? 4]!;

/** Chairs at the table, which is the length of every `SeatTuple`: never fewer than four. */
export const chairCount = (def: Sized): number => Math.max(4, def.seatCount ?? 4);

/** The chair `by` places clockwise of `seat` at a table of `chairs`. */
export const seatAfter = (seat: SeatIndex, chairs: number, by = 1): SeatIndex => (((seat + by) % chairs) as SeatIndex);

/** A `SeatTuple` for a table of `chairs`, each entry from `fn`. */
export const fillSeats = <T>(chairs: number, fn: (seat: SeatIndex) => T): SeatTuple<T> =>
  Array.from({ length: chairs }, (_, i) => fn(i as SeatIndex)) as unknown as SeatTuple<T>;

/** Update one seat's value in a SeatTuple. Returns a new tuple; original unchanged. */
export const setSeat = <T>(t: SeatTuple<T>, seat: SeatIndex, val: T): SeatTuple<T> => {
  const r = [...t];
  r[seat] = val;
  return r as unknown as SeatTuple<T>;
};

/** Map across every chair. */
export const mapSeats = <T, U>(t: SeatTuple<T>, fn: (val: T, seat: SeatIndex) => U): SeatTuple<U> =>
  t.map((v, i) => fn(v, i as SeatIndex)) as unknown as SeatTuple<U>;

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
  /**
   * The seat whose hand the flipped card was dealt into (Whist family: the
   * dealer's last card). Stays set after that seat plays it — readers check
   * the tricks to know whether it is still held. Unset when the flip is a
   * top-of-deck reveal that no hand holds (Oh Hell, Wizard). Public: every
   * player saw the card land, so it is projected verbatim and lets
   * determinization over a reconstructed view (whose opponent hands are
   * placeholders) seat the card without scanning real hands.
   */
  readonly flippedCardHolder?: SeatIndex;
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

/** A hand's blind-bidding state (`BiddingProtocol.blind`; Spades' blind nil). */
export interface BlindBidState {
  /** Seats that may still bid blind: their cards are dealt but they have not looked. */
  readonly open: SeatTuple<boolean>;
  /** Seats that bid blind this hand. */
  readonly declared: SeatTuple<boolean>;
  /** How far each seat's side trailed when the hand was dealt (0 for a side level or ahead). */
  readonly behind: SeatTuple<number>;
}

/**
 * Where a pass goes. `'discard'` (Ninety-Nine) sends nobody anything: the
 * selected cards leave the hand face down and their suits encode the seat's
 * bid (`PassingProtocol.bidOf`). `'hide'` (Under the Rose) sends nobody
 * anything either: the selected card stays in the hand, face down to the
 * other seats until it is played (`HandState.faceDown`), and a hand played
 * face up is opened only once every seat has chosen.
 */
export type PassDirection = 'left' | 'right' | 'across' | 'none' | 'discard' | 'hide';

/**
 * Ninety-Nine's premium bids, made with the discard: `declare` turns the
 * bid-cards face up for the hand, `reveal` also plays with the hand exposed.
 * Only one seat's premium stands (`resolvePremium`).
 */
export type Premium = 'declare' | 'reveal';

export interface PassingState {
  readonly direction: PassDirection;
  /** Each seat's selection, or null if they haven't selected yet. */
  readonly selections: SeatTuple<readonly Card[] | null>;
  /**
   * Bid-by-discard only: each seat's premium intent, committed with its
   * discard (null = none). Hidden like the selection until the discards
   * resolve. Absent for every other passing game.
   */
  readonly premiums?: SeatTuple<Premium | null>;
}

/** The premium that stands after a bid-by-discard: who made it, and which. */
export interface PremiumBid {
  readonly seat: SeatIndex;
  readonly kind: Premium;
}

/**
 * A record of one seat's completed outgoing pass (Hearts): the cards it passed
 * and the seat that received them. Stamped onto HandState at the pass swap and
 * kept for the rest of the hand. Its purpose is information-set fidelity for
 * imperfect-information bots: a real player knows exactly which cards they handed
 * to which opponent, and that those cards sit in that opponent's hand until
 * played — so determinize must not randomize a seat's own passed cards across
 * every opponent.
 *
 * Server-authoritative / local only: it is NOT projected onto the wire (the
 * projection lists fields explicitly and omits it), so no client ever learns
 * another seat's pass. A determinizing bot reads only its OWN entry.
 */
export interface PassRecord {
  readonly to: SeatIndex;
  readonly cards: readonly Card[];
}

/**
 * Cards a seat lays face up before the first lead and then takes back into
 * its hand (Pinochle's meld): what they are, what they score, and the
 * combinations that make them up. Public from the moment play starts.
 */
export interface MeldShow {
  /** Every card shown, each once (a card may serve several combinations). */
  readonly cards: readonly Card[];
  readonly points: number;
  readonly items: readonly MeldItem[];
}

/** One scoring combination in a meld ("Run", "Aces around"). */
export interface MeldItem {
  readonly name: string;
  readonly points: number;
  readonly cards: readonly Card[];
}

// ─── Auction (Bridge) ───────────────────────────────────────────────────────
//
// Bridge replaces the single-number-per-seat `bidding` phase with a multi-round
// AUCTION of calls. These types are additive — the numeric `Bid` path above is
// untouched, so the trick-count bidding games (Oh Hell, Wizard, Spades) keep
// working unchanged. See STAGE6_BRIDGE_PLAN.md §3 D1.

/** Trump denomination of a bid: a standard suit or No-Trump. `notrump` stays OUT of `Suit`. */
export type Strain = StandardSuit | 'notrump';

/**
 * A bid's level, as the game says it aloud; the def's `AuctionProtocol`
 * decides which are legal and what they mean. Bridge: 1–7, odd tricks above
 * the 6-trick "book" (1 ⇒ 7 tricks, 7 ⇒ 13). Five Hundred: 6–10, the tricks
 * themselves. Pinochle: the points bid, 250 and up in tens.
 */
export type Level = number;

/** Five Hundred's two misère bids. */
export type Misere = 'closed' | 'open';

/** Doubling state of the standing bid / final contract. */
export type Doubling = 'none' | 'doubled' | 'redoubled';

/**
 * What the winner of the bidding says it will play, where the bid itself is
 * only a number (Skat): the game, and the extras it stakes. Public once made.
 */
export interface Declaration {
  /** A trump suit; 'grand' (only the four jacks are trumps); or 'null' (no trumps, and the declarer must lose every trick). */
  readonly game: StandardSuit | 'grand' | 'null';
  /** Played from the hand as dealt: the kitty stays face down, unseen. */
  readonly hand?: true;
  /** Announced beforehand (hand games only): the declarer will take 90 card points or more. */
  readonly schneider?: true;
  /** Announced beforehand (hand games only): the declarer will take every trick. */
  readonly schwarz?: true;
  /** The declarer plays with its cards face up. */
  readonly ouvert?: true;
}

/** One auction call. A bid names a level+strain; pass/double/redouble are bare. */
/** Bid Whist: 'up' ranks the cards ace-high as usual; 'down' turns the suit over (ace, then 2, 3 … king). */
export type BidDirection = 'up' | 'down';

export type Call =
  | {
      readonly kind: 'bid';
      readonly level: Level;
      readonly strain: Strain;
      /**
       * Bid Whist: a trump bid says which way the cards will rank ("4 uptown",
       * "4 downtown") and names no suit: `strain` stays 'notrump' until the
       * winner names one. Absent on every other bid, and on Bid Whist's
       * no-trump bids, whose direction the winner names afterwards.
       */
      readonly direction?: BidDirection;
      /**
       * Five Hundred: a bid to lose every trick, playing alone at no-trumps
       * (`'open'`: with the hand face up after the first trick). `level` and
       * `strain` then only place the bid among the others for the engine's
       * record; the def's `AuctionProtocol` ranks and prices it.
       */
      readonly misere?: Misere;
    }
  | { readonly kind: 'pass' }
  | { readonly kind: 'double' }
  | { readonly kind: 'redouble' };

/**
 * A partnership's bidding system in an auction game: an agreement both sides
 * may read (a convention card), so it is public. The bots define what each id
 * means (src/bots/bridgeSystems.ts); the engine never reads it.
 */
export type BiddingSystemId = 'sa' | 'forcingClub';

/**
 * How one player bids within the partnership's system: sound, aggressive or
 * cautious. A style moves ranges (how light an opening, how thin a game), so
 * like the system it is disclosed: the explanations and the bid card state the
 * ranges of the player who made the call (src/bots/bridgePersona.ts).
 */
export type BiddingStyleId = 'standard' | 'dasher' | 'anchor';

/** Each partnership's system, indexed by side (0 = the first pair, 1 = the second). */
export interface BiddingAgreements {
  readonly systems: readonly [BiddingSystemId, BiddingSystemId];
  /** Each seat's style, indexed by seat; absent (or a seat past its end) is 'standard'. */
  readonly styles?: readonly BiddingStyleId[];
}

/** A call tagged with the seat that made it. The auction's ordered history is `SeatedCall[]`. */
export interface SeatedCall {
  readonly seat: SeatIndex;
  readonly call: Call;
}

/**
 * The resolved contract, derived once at auction-end and stamped onto HandState.
 * `declarer` is the FIRST member of the contract side to have named the final
 * strain (not necessarily the last bidder); `dummy` is the declarer's partner.
 */
export interface Contract {
  readonly level: Level;
  readonly strain: Strain;
  readonly doubling: Doubling;
  readonly declarer: SeatIndex;
  readonly dummy: SeatIndex;
  /**
   * Five Hundred: the declarer's partner plays their own hand, unseen. There is
   * no dummy to expose or control; `dummy` still names the partner.
   */
  readonly noDummy?: true;
  /**
   * Bid Whist: which way the cards rank this hand. Set by a trump bid, or
   * named by the declarer after a no-trump bid (until then it is absent).
   */
  readonly direction?: BidDirection;
  /**
   * Bid Whist: the bid was for a trump suit its winner has still to name
   * (`strain` reads 'notrump' until then). Cleared when the suit is named.
   */
  readonly trumpToName?: true;
  /** Five Hundred: the contract is to lose every trick (`Call.misere`). */
  readonly misere?: Misere;
  /**
   * Skat: the game the declarer announced after the bidding (the bid is only
   * a number, kept in `level`). Absent until it is announced; `strain` then
   * holds the trump suit, or 'notrump' for a grand or a null.
   */
  readonly declared?: Declaration;
}

/** Static, rules-level partnership pairing, e.g. `[[0,2],[1,3]]`. */
export type Partnerships =
  readonly [readonly [SeatIndex, SeatIndex], readonly [SeatIndex, SeatIndex]];

/**
 * The cross-table pairing: seats 0 & 2 (N-S, partnership 0) against 1 & 3
 * (E-W, partnership 1). It is the ONLY pairing supported. `Partnerships` is
 * threaded through the auction and bots as a value, but `partnerOf`, the
 * wire's N-S/E-W vulnerability projection and the UI's seat compass all
 * assume it, so a GameDef with any other pairing is not supported.
 */
export const CROSS_TABLE: Partnerships = [[0, 2], [1, 3]];

/**
 * How a card ranks in a trick (ROADMAP 6: the one seam Euchre's bowers need).
 * `effectiveSuit` is the suit a card belongs to for following and for winning
 * — Euchre's left bower, the jack of the same colour as trump, counts as trump
 * — and `rankValue` orders the cards of one suit, higher wins (the right bower
 * outranks the left bower outranks the ace). A ranking must return a special
 * card's printed suit (wizard / jester) unchanged. `STANDARD_RANKING` is the
 * printed suit and rank; the engine, the legal-move rules and the bots read a
 * def's `ranking` and default to it, so a def without one is unchanged.
 */
export interface CardRanking {
  readonly effectiveSuit: (card: Card, trump: Suit | null) => Suit;
  readonly rankValue: (card: Card, trump: Suit | null) => number;
  /**
   * With no trump named, the effective suit that still wins like a trump
   * (Five Hundred's joker in no-trumps: it may be played only when void in
   * the suit led, and wins any trick it is played to). Absent: none.
   */
  readonly trumpWhenNoTrump?: Suit;
  /**
   * The game lets a player trump a side-suit lead while still holding the
   * suit led (Pitch: "follow suit or trump"), so a trump played to a side
   * suit shows no void. Read by the table memory's void inference.
   */
  readonly mayTrumpInstead?: boolean;
  /**
   * An effective suit whose cards are dead: they never win a trick, and when
   * one is led the next live card sets the suit to follow (Bid Whist's jokers
   * in no trump). Absent: none.
   */
  readonly nullSuit?: Suit;
  /**
   * A player who cannot follow suit must play a trump if they hold one
   * (Romanian Whist). The legal-move rule enforces it; this flag lets card
   * memory read a plain discard as showing out of trumps as well.
   */
  readonly mustTrumpWhenVoid?: boolean;
  /**
   * A card that may be played to any trick, even by a player who holds the
   * suit led (Rook's bird card). `mustFollowLeadWith` allows it beside the
   * followers, and card memory reads no void from it.
   */
  readonly freeCard?: (card: Card, trump: Suit | null) => boolean;
}

/** How far the duty to beat the cards already played goes (`mustFollowTrumpAndHead`). */
export type HeadRule = 'always' | 'trumpOnly';

export const STANDARD_RANKING: CardRanking = Object.freeze({
  effectiveSuit: (card: Card): Suit => card.suit,
  rankValue: (card: Card): number => card.rank,
});

/** Partner of a seat in the `CROSS_TABLE` pairing (0↔2, 1↔3). */
export const partnerOf = (seat: SeatIndex): SeatIndex => (((seat + 2) % 4) as SeatIndex);

/** Which partnership (0 or 1) a seat belongs to, given a partnership pairing. */
export const teamOf = (partnerships: Partnerships, seat: SeatIndex): 0 | 1 =>
  partnerships[0][0] === seat || partnerships[0][1] === seat ? 0 : 1;

/**
 * The bid a driver submits for a bidding strategy that has no `chooseBid`.
 * Defaults to 0, but bids 1 when 0 is forbidden by the Oh Hell hook rule (the
 * dealer's `hookForbidden`). 1 is always legal there — `hookForbidden` is a
 * single value and the hand size is ≥ 1 — so this never trips the engine's bid
 * checks. Shared by the bot drivers (simulator, LocalClient, useMatch) so they
 * agree, instead of one bidding 0 and wedging the dealer turn, one defaulting
 * safely, and one throwing uncaught.
 */
export const fallbackBid = (hookForbidden: number | null): number =>
  hookForbidden === 0 ? 1 : 0;


// ─── Co-operative play: tasks and signals ───────────────────────────────────
//
// A co-operative game (The Muted Horn) is won or lost by the whole table. The
// hand carries a list of TASKS (what must happen), who owns each, and the
// SIGNALS seats have sent: the one piece of talk the rules allow. All of it is
// public. The def's `CoopProtocol` says what the tasks are and judges them;
// the engine runs the briefing (claims, then signals) and ends the hand the
// moment the tasks are settled.

/** Where a task must fall among the deliveries: first of all, last of all, or in numbered order. */
export type TaskMark = 'first' | 'last' | number;

export interface Task {
  /** The def's own word for the task ('letter', 'lieLow', 'count', 'handDelivery'); the engine never reads it. */
  readonly kind: string;
  /** The card the task names, when it names one. */
  readonly card?: Card;
  /** A second card the task names (two cards that must fall together). */
  readonly also?: Card;
  /** True when `owner` is known by all to hold `card`: the task was dealt to its holder. */
  readonly held?: true;
  /** The suit the task names, when it names a suit and no card yet. */
  readonly suit?: Suit;
  readonly mark?: TaskMark;
  /** The seat that must do it: set at the deal, or by a claim; null for a task the whole table carries. */
  readonly owner: SeatIndex | null;
  /** Taken in the briefing's claim step (false: dealt with its owner, or to the table). */
  readonly claimable: boolean;
  /** A number the owner named with the claim (the count: tricks to win exactly). */
  readonly value?: number;
  readonly status: 'open' | 'done' | 'failed';
  /** The trick (0-based) that settled it. */
  readonly settledAt?: number;
}

/** Where a shown card stood in its suit in the sender's hand: the highest, the lowest, the only one, or none of those. */
export type SignalTag = 'highest' | 'lowest' | 'only' | 'middle';

/** What a signal says about its card, beyond showing it: the def decides which (`CoopProtocol.signalSays`). */
export interface SignalSays {
  readonly tag?: SignalTag;
  /** Cards of the shown card's suit in the hand when it was sent, the shown card included. */
  readonly count?: number;
}

/** A claim in a co-operative briefing: the task taken, and the number named with it. */
export interface Claim {
  readonly task: number;
  readonly value?: number;
}

/** A signal: a card shown from the hand, and what the rules had it say about that card. */
export interface Signal extends SignalSays {
  readonly card: Card;
  /** Cards the seat had already played when it sent the signal, so a reader can tell what it has played since. */
  readonly played: number;
}

export interface CoopState {
  readonly tasks: readonly Task[];
  /** Every signal each seat has sent this hand, oldest first. */
  readonly signals: SeatTuple<readonly Signal[]>;
  /** Signals each seat may still send. */
  readonly signalsLeft: SeatTuple<number>;
  /** When the table shares its signals: how many are left between everyone. Absent: only the per-seat limit. */
  readonly signalPool?: number;
  /** What a signal says this hand, for the table to show: the card's standing in its suit, the count of the suit, or the card alone. */
  readonly signalKind?: 'tag' | 'count' | 'card';
  /** Cards dealt to nobody and turned face up (the dead letter at a table of three). */
  readonly aside?: readonly Card[];
  readonly result: 'open' | 'won' | 'lost';
  /** The def's label for what is being played (the lot number), for the table and the record. */
  readonly stage?: number;
  /** The def raised this hand's signal allowance because the stage keeps failing; the table says why. */
  readonly relief?: true;
}

/**
 * How a def runs a co-operative hand. `initialHandState` deals the tasks
 * (`InitialHandState.coop`) and opens in the `briefing` phase.
 */
export interface CoopProtocol {
  /**
   * Every claim `seat` may make now: a task still open (its index in
   * `coop.tasks`), with each number it may name when the task asks for one.
   * Empty: the seat has nothing it may take, and the claim round passes it by.
   */
  readonly claims: (state: HandState, seat: SeatIndex) => readonly Claim[];
  /** The cards `seat` may show as a signal now (never a trump, in The Muted Horn). */
  readonly signalable: (state: HandState, seat: SeatIndex) => readonly Card[];
  /** What a signal showing `card` says about it now (true by construction: the engine stamps it). Absent: the card alone. */
  readonly signalSays?: (state: HandState, seat: SeatIndex, card: Card) => SignalSays;
  /**
   * The tasks after a claim round or a completed trick: each one open, done or
   * failed, and the hand's result. Called by the engine with the trick
   * already in `completedTricks`; when the last card has been played it must
   * answer 'won' or 'lost'.
   */
  readonly judge: (state: HandState) => CoopState;
  /** What is being played, for the table to read out before the hand: the stage's name, its story, and any rule it changes. */
  readonly brief?: (state: HandState) => readonly string[];
  /**
   * A game played as a run of numbered stages (The Muted Horn's lots): how
   * many there are, and the match accumulator that starts a match at one of
   * them (`makeMatch({aux})`), so a table can pick up where it left off.
   */
  readonly stages?: {
    readonly count: number;
    readonly startAt: (stage: number) => MatchAux;
    /** The stages come in named runs of `size` (The Muted Horn's circuits), for a table to choose where to start. */
    readonly groups?: { readonly size: number; readonly names: readonly string[] };
    /** A stage's own name, without its number. */
    readonly nameOf?: (stage: number) => string;
  };
}

/** Cards of `card`'s suit in `hand`, by the ranking in force (what a signal's count says). */
export const signalCount = (hand: readonly Card[], card: Card, ranking: CardRanking, trump: Suit | null): number =>
  hand.filter((c) => ranking.effectiveSuit(c, trump) === ranking.effectiveSuit(card, trump)).length;

/** Where `card` stands in its suit in `hand`, by the ranking in force (what a signal's tag says). */
export function signalTag(hand: readonly Card[], card: Card, ranking: CardRanking, trump: Suit | null): SignalTag {
  const suit = ranking.effectiveSuit(card, trump);
  const mine = ranking.rankValue(card, trump);
  const others = hand.filter((c) => c.id !== card.id && ranking.effectiveSuit(c, trump) === suit).map((c) => ranking.rankValue(c, trump));
  if (others.length === 0) return 'only';
  if (others.every((v) => v < mine)) return 'highest';
  if (others.every((v) => v > mine)) return 'lowest';
  return 'middle';
}

/** May `seat` send a signal now, by its own allowance and the table's shared pool? */
export const maySignal = (coop: CoopState, seat: SeatIndex): boolean =>
  coop.result === 'open' && (coop.signalsLeft[seat] ?? 0) > 0 && (coop.signalPool === undefined || coop.signalPool > 0);

// ─── Hand phase (discriminated union) ───────────────────────────────────────

/**
 * Euchre's trump-selection call (ROADMAP 6). Round 1: each seat from the
 * dealer's left may `orderUp` the turned card's suit or `pass`; on an order-up
 * the dealer takes the turned card into hand and must `discard` one. Round 2
 * (all four passed): each seat may `name` any suit but the turned-down one, or
 * pass — except the dealer, who must name ("stick the dealer": the engine has
 * no PRNG in `applyMove`, so a redeal is not expressible).
 */
export type TrumpCall =
  | { readonly kind: 'pass' }
  /** `alone` (Euchre): the maker plays the hand without their partner, whose cards are set aside. */
  | { readonly kind: 'orderUp'; readonly alone?: true }
  | { readonly kind: 'name'; readonly suit: StandardSuit; readonly alone?: true }
  | { readonly kind: 'discard'; readonly card: Card }
  /** Bid Whist: the winner of a no-trump bid says which way the cards rank. */
  | { readonly kind: 'direction'; readonly direction: BidDirection }
  /** Skat: the declarer picks up the kitty (and will discard as many cards) before announcing a game. */
  | { readonly kind: 'takeKitty' }
  /** Skat: the declarer announces the game (`Declaration`). */
  | { readonly kind: 'declare'; readonly declaration: Declaration }
  /** The challenge after the game is announced (Skat's Kontra): a defender doubles what the hand scores. */
  | { readonly kind: 'double' }
  /** The declarer's answer to a double (Skat's Re): doubled again. */
  | { readonly kind: 'redouble' };

export type HandPhase =
  | { readonly kind: 'bidding'; readonly bidder: SeatIndex; readonly bids: BidsState; readonly hookForbidden: Bid | null }
  | {
      /**
       * Euchre's trump selection (see `TrumpCall`). The turned card is
       * `trump.flippedCard` (public); in round 2 its suit is `trump.ineligible`.
       * Fully public, so it is projected verbatim.
       */
      readonly kind: 'trumpSelection';
      readonly toAct: SeatIndex;
      readonly round: 1 | 2;
      /** Seats that passed this round, in order. */
      readonly passes: readonly SeatIndex[];
      /** The seat that ordered up or named trump, once one has. */
      readonly maker: SeatIndex | null;
      /** True after an order-up: the dealer holds six cards and `toAct` (the dealer) must discard one. */
      readonly awaitingDiscard: boolean;
      /**
       * Knockout Whist: the one seat that names trump, from any suit, and may
       * not pass (no turned card, no rounds). Absent for Euchre, whose
       * stick-the-dealer rule is the same "must name" for the dealer.
       */
      readonly namer?: SeatIndex;
      /** Euchre: a maker may go alone (`alone` on the call); the partner then sits the hand out. */
      readonly loners?: true;
      /** The maker called alone: set between an order-up and the dealer's discard. */
      readonly alone?: true;
      /**
       * Euchre's "dealer's partner can't order up" house rule: in round 1 the
       * dealer's partner may only pass. Absent: anyone may order up.
       */
      readonly partnerPasses?: true;
      /**
       * Five Hundred's kitty exchange: the declarer has taken the kitty and
       * discards this many more cards, one call at a time (`awaitingDiscard`
       * is true throughout; trump is already the contract's). Absent for
       * Euchre's single discard of the turned card.
       */
      readonly discards?: number;
      /**
       * Bid Whist: what the `namer` names. Absent: a trump suit. 'direction':
       * the bid was no trump and the namer says which way the cards rank.
       * 'game' (Skat): the namer announces a whole game (`Declaration`), from
       * the hand as dealt or after taking the kitty and discarding; the
       * kitty exchange (`discards`) then returns to this step.
       */
      readonly names?: 'direction' | 'game';
      /** The namer takes the kitty (the kitty exchange above) once it has named. */
      readonly kittyNext?: true;
      /**
       * The challenge (`AuctionProtocol.challenge`, Skat's Kontra and Re): the
       * game is announced and, before the first lead, each defender in turn
       * may `double` or `pass`; after a double the declarer may `redouble`
       * or `pass`. Present: the challenge is on, and these are the seats
       * still to be asked after `toAct`. `Contract.doubling` holds the answer.
       */
      readonly challenge?: readonly SeatIndex[];
    }
  | {
      /**
       * Bridge's multi-round auction. A genuinely distinct kind from 'bidding'
       * (whose `bids` is one number per seat). The auction ends after three
       * consecutive passes following a bid, or four opening passes (passed out).
       */
      readonly kind: 'auction';
      readonly toCall: SeatIndex;
      readonly calls: readonly SeatedCall[];
      /** The highest bid so far and who made it; null until someone bids. */
      readonly standingBid: { readonly level: Level; readonly strain: Strain; readonly by: SeatIndex; readonly misere?: Misere } | null;
      /** Doubling state of the standing bid. */
      readonly doubling: Doubling;
      /** Consecutive passes since the last bid (or from the auction's start). */
      readonly consecutivePasses: number;
    }
  | { readonly kind: 'passing'; readonly pass: PassingState }
  | {
      /**
       * A co-operative hand's briefing, before the first lead (`CoopProtocol`).
       * `claim`: seats take the open tasks one at a time, in turn. `signal`:
       * each seat in turn sends a signal or holds it for later (`left` seats
       * still to answer). Fully public.
       */
      readonly kind: 'briefing';
      readonly step: 'claim' | 'signal';
      readonly toAct: SeatIndex;
      readonly left: number;
    }
  | { readonly kind: 'playing'; readonly trick: ActiveTrick; readonly currentPlayer: SeatIndex; readonly tricksPlayed: number }
  | { readonly kind: 'scoring'; readonly result: HandScoreResult };

export type HandPhaseKind = HandPhase['kind'];

// ─── Hand state ─────────────────────────────────────────────────────────────

/** One other table's result for one deal (`GameDef.referenceTable`). */
export interface ReferenceTableResult {
  /** The raw per-seat hand scores the other table's play produced (its `def.scoring`). */
  readonly handScores: SeatTuple<number>;
  /** A short label for the summary, e.g. "4♠ by S, 10 tricks, +620". */
  readonly label: string;
  /** The other table's auction, when the game has one (for the summary). */
  readonly auction?: readonly SeatedCall[];
}

/**
 * The other tables' results for one deal (`GameDef.referenceTable`). The top
 * level is the first table (the one a two-table teams match compares with);
 * `field`, when the def plays more than one table (`fieldSize`), holds every
 * table in order, the first included. A reference with no `field` (an old
 * save, a one-table def) is a field of one.
 */
export interface ReferenceResult extends ReferenceTableResult {
  readonly field?: readonly ReferenceTableResult[];
}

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
  /**
   * Euchre: the seat that made trump (ordered it up or named it), stamped when
   * trump selection ends; its team is the makers for scoring. Absent for games
   * without the phase, null before it resolves. Public.
   */
  readonly maker?: SeatIndex | null;
  /**
   * Bridge: the contract resolved at auction-end (declarer/dummy/level/strain/
   * doubling). null/absent for non-auction games and before the auction closes.
   */
  readonly contract?: Contract | null;
  /**
   * Bridge: this board's per-partnership vulnerability, stamped at deal time
   * from the board number (the 16-board duplicate cycle). The UI badge reads it;
   * scoring reads the resolved `declarerVulnerable` below.
   */
  readonly vulnerability?: { readonly ns: boolean; readonly ew: boolean };
  /**
   * Bridge: whether the declaring side is vulnerable, resolved at auction-end
   * from `vulnerability` + the declaring side. The pure scoring stage reads only
   * this (it never sees MatchState).
   */
  readonly declarerVulnerable?: boolean;
  /**
   * The seat whose hand is publicly exposed (Bridge's dummy), set by the engine
   * once the opening lead is played; null otherwise. The projection layer reveals
   * this seat's cards — the single sanctioned relaxation of hidden-hand hiding.
   */
  readonly exposedSeat?: SeatIndex | null;
  /**
   * Seats dealt into this hand, when a def deals unequally (`dealSizes`);
   * absent when every seat plays. Public: everyone sees who is out.
   */
  readonly seatsInPlay?: SeatTuple<boolean>;
  /**
   * Blind bidding (Spades' blind nil): which seats may still bid before
   * looking at their cards, and which did. Absent unless the def's deal
   * offers it this hand. Public; the projection hides an `open` seat's own
   * cards from that seat until it bids blind or looks.
   */
  readonly blind?: BlindBidState;
  /**
   * The match's house rules, stamped on the hand at the deal when at least
   * one is switched on (absent otherwise, and for a game that declares none),
   * so a rule that acts after the deal (Hearts' jack of diamonds in the
   * scoring, Spades' blind nil in the bidding) can read it from the hand.
   * A def may also return them from `initialHandState` (Black Maria).
   * Public: every player knows the table's rules.
   */
  readonly houseRules?: HouseRules;
  /**
   * The same deal's result at the other table, for a def that compares
   * against one (`GameDef.referenceTable`): stamped by the driver that dealt
   * the hand (`withOtherTable` in sim/runner.ts), read by the def's scoring. SERVER-ONLY,
   * never projected: it says how the cards lie (who made what). Clients see
   * its effect through the scored hand's breakdown (`otherTable`, the IMPs).
   */
  readonly reference?: ReferenceResult;
  /**
   * Bridge: the full, ordered auction (every seat's call) preserved once the
   * auction closes, so the UI can show who bid what for the rest of the hand —
   * the live `calls` only live on the `auction` phase, which is gone during play.
   * Absent for non-auction games and during the auction itself (read `phase.calls`
   * while bidding is live).
   */
  readonly auctionRecord?: readonly SeatedCall[];
  /**
   * Hearts: each seat's completed outgoing pass, stamped at the pass swap and
   * kept for the rest of the hand (absent for non-passing games, "hold" hands,
   * and before the swap). Read only by `determinize` (for the perspective's own
   * entry); only the viewer's own entry is projected, as `PlayerView.ownPass`.
   */
  readonly passLog?: SeatTuple<PassRecord | null>;
  /**
   * Five Hundred: the undealt kitty, taken by the declarer when the auction
   * closes (then empty), and afterwards the declarer's discards. SERVER-ONLY,
   * never projected: nobody else ever sees these cards.
   */
  readonly kitty?: readonly Card[];
  /**
   * The seat that picked the kitty up and so knows what lies there now (its
   * own discards): set by every kitty exchange (Five Hundred, Bid Whist,
   * Rook, Skat). Absent while nobody has looked, which in a Skat Hand game is
   * the whole hand. Public: everyone saw who took it.
   */
  readonly kittySeenBy?: SeatIndex;
  /**
   * Bid-by-discard (Ninety-Nine): each seat's three bid-cards, set aside at
   * the discard. SERVER-ONLY except where the seat's bid is public: the
   * projection shows a seat its own, everyone the premium seat's, and all of
   * them once the hand is scored. A seat with a hidden bid shows null.
   */
  readonly discards?: SeatTuple<readonly Card[] | null>;
  /**
   * Bid-by-discard: which seats' bids are still secret. Public flags (everyone
   * knows WHO is hiding a bid, not what it is). The projection masks `bids`
   * and `discards` for these seats, except to the seat itself. Cleared to all
   * false when the hand is scored.
   */
  readonly hiddenBids?: SeatTuple<boolean>;
  /** Bid-by-discard: the premium (declare / reveal) that stood this hand, or null. Public. */
  readonly premium?: PremiumBid | null;
  /**
   * The match scores and target when the hand was dealt, for a def that
   * asks (`InitialHandState.standing`): Pitch's bots bid harder when a made
   * bid would take a side out. Public, and projected on the wire views.
   */
  readonly standing?: MatchStanding;
  /**
   * What each seat showed before the first lead (`GameDef.meld`; Pinochle),
   * stamped when play starts. Public: the cards were on the table. A shown
   * card is back in its owner's hand until it is played, which the projection
   * leaves hidden but determinization honours.
   */
  readonly melds?: SeatTuple<MeldShow>;
  /** A co-operative hand's tasks, signals and result (`GameDef.coop`). Public. */
  readonly coop?: CoopState;
  /**
   * Every hand lies face up for the whole hand (`GameDef.openHands`; Under
   * the Rose). Stamped at the deal. The projection then sends every seat's
   * cards to everyone: a deliberate, whole-table relaxation of hidden hands,
   * as `exposedSeat` is for one seat.
   */
  readonly openHands?: true;
  /**
   * The one card each seat holds face down in a hand otherwise played face
   * up (a pass of direction `'hide'`): its id, or null once the seat has
   * played it (or holds no card). Set when every seat has chosen its card,
   * before the bidding. Only its owner may know which card
   * it is: the projection leaves it out of the cards it shows of that seat,
   * and a state rebuilt from a view, or masked for a bot (`sealedFor`),
   * holds a card back in its place (`faceDownBack`) and that back's id here.
   */
  readonly faceDown?: SeatTuple<string | null>;
  /**
   * The challenges made this hand, in order (`GameDef.challenge`). Public:
   * each was said aloud and answered in front of the table.
   */
  readonly challenges?: readonly Challenge[];
}

/**
 * One challenge of a sealed bid (`GameDef.challenge`): `by`, about to lead,
 * said that `target` bid `bid`. `right` is the answer, stamped by the engine
 * from the bid itself; `stake` is what the def put on it at that moment.
 */
export interface Challenge {
  readonly by: SeatIndex;
  readonly target: SeatIndex;
  readonly bid: number;
  readonly right: boolean;
  readonly stake: number;
  /** The trick it was made at the lead to, counted from 1. */
  readonly trick: number;
  /** The points it moved, where that is not the stake itself (`ChallengeProtocol.odds`). */
  readonly pays?: number;
}

/** The points a challenge moved: to the caller when it was right, from the caller when it was wrong. */
export const challengePays = (c: Challenge): number => c.pays ?? c.stake;

/**
 * Challenging a sealed bid during play (Under the Rose's call). A seat about
 * to lead may name another seat's bid: right, the seal is broken for everyone
 * (`hiddenBids`); wrong, that number is known not to be it. The engine keeps
 * the record (`HandState.challenges`); what it costs and pays is the def's
 * scoring.
 */
export interface ChallengeProtocol {
  /** What a challenge made now would stake; 0 when none may be made at this lead. */
  readonly stake: (state: HandState) => number;
  /** How many challenges one seat may make in a hand. */
  readonly perSeat: number;
  /**
   * What a challenge wins and loses, in stakes, when it is not one for one
   * (a house rule, or a test rule of bench/under-the-rose-rules.ts). The
   * engine stamps what each challenge moved (`Challenge.pays`), the def's
   * scoring pays it, and a bot reads it to know how sure it must be.
   */
  readonly odds?: (state: HandState) => { readonly right: number; readonly wrong: number };
}

/** Has `target`'s bid already been named wrongly as `bid` this hand? */
export const struckBid = (state: HandState, target: SeatIndex, bid: number): boolean =>
  (state.challenges ?? []).some((c) => c.target === target && c.bid === bid && !c.right);

/**
 * The seats `seat` may challenge now, with the stake, or null when it may
 * challenge nobody: it must be about to lead, the def must put a stake on
 * this lead, it must have a challenge left, and a target must still hold a
 * sealed bid.
 */
export function challengeOpen(
  def: { readonly challenge?: ChallengeProtocol },
  state: HandState,
  seat: SeatIndex,
): { readonly stake: number; readonly wins: number; readonly loses: number; readonly targets: readonly SeatIndex[] } | null {
  const phase = state.phase;
  if (!def.challenge || phase.kind !== 'playing' || phase.currentPlayer !== seat || phase.trick.plays.length > 0) return null;
  const made = (state.challenges ?? []).filter((c) => c.by === seat).length;
  if (made >= def.challenge.perSeat) return null;
  const stake = def.challenge.stake(state);
  if (stake <= 0) return null;
  const targets: SeatIndex[] = [];
  // By the flags alone: a seat's view of another's sealed bid is blank, and it may still call it.
  state.hiddenBids?.forEach((hidden, s) => {
    if (hidden && s !== seat) targets.push(s as SeatIndex);
  });
  if (targets.length === 0) return null;
  const odds = def.challenge.odds?.(state);
  return { stake, wins: (odds?.right ?? 1) * stake, loses: (odds?.wrong ?? 1) * stake, targets };
}

/**
 * The seat that controls (and plays) a given seat's turn. Bridge's declarer
 * plays the dummy's cards once the contract is set; every other seat controls
 * itself. One source of truth for the "declarer controls the dummy" rule, shared
 * by the engine, server, bots, and UI turn drivers.
 */
export const controllerOf = (hand: HandState, seat: SeatIndex): SeatIndex =>
  hand.contract && !hand.contract.noDummy && seat === hand.contract.dummy ? hand.contract.declarer : seat;

// ─── Match state ────────────────────────────────────────────────────────────

/**
 * Opaque cross-hand match accumulator. A place for state that must persist
 * between hands of a match (Spades sandbags), shaped by the game's
 * `finalizeMatch` hook. Absent for games with no cross-hand state.
 */
export type MatchAux = Readonly<Record<string, unknown>>;

export interface MatchState {
  readonly defId: string;
  readonly targetScore: number;
  readonly cumulativeScores: SeatTuple<number>;
  readonly handNumber: number;
  readonly dealer: SeatIndex;
  readonly winners: readonly SeatIndex[] | null;
  /** Cross-hand accumulator (Spades sandbags); set by `finalizeMatch`. */
  readonly aux?: MatchAux;
  /**
   * The house rules this match plays (every id in `GameDef.houseRules`,
   * resolved against its default when the match was made). Absent for a game
   * that declares none. Fixed for the whole match.
   */
  readonly houseRules?: HouseRules;
}

/** What a def may read about the match when it sizes a hand: its length and its house rules. */
export interface MatchShape {
  /** The match's target: points, or hands for a `matchLength: 'hands'` game. */
  readonly targetScore: number;
  readonly houseRules: HouseRules;
}

/**
 * A rule a table may switch on or off for a whole match (Euchre's "dealer's
 * partner can't order up").
 * The engine never reads one by id: it resolves the set when the match is
 * made and hands it to the def's own hooks (`DealContext.houseRules`), and the
 * def puts whatever a later rule needs into the hand it deals.
 */
export interface HouseRule {
  readonly id: string;
  /** A few words for a toggle ("Dealer’s partner can’t order up"). */
  readonly label: string;
  /** One or two player-facing sentences on what changes. */
  readonly description: string;
  /** On unless a table turns it off. A default of true is the game as shipped. */
  readonly default: boolean;
}

/** House-rule id → on/off, as resolved for one match. */
export type HouseRules = Readonly<Record<string, boolean>>;

/** Input to `GameDef.finalizeMatch`: the just-scored hand and its per-seat scores. */
export interface FinalizeMatchContext {
  readonly aux: MatchAux | undefined;
  readonly hand: HandState;
  readonly handScores: SeatTuple<number>;
  /** The cumulative scores with this hand's `handScores` already added. */
  readonly cumulative: SeatTuple<number>;
  /** The match's target score. */
  readonly targetScore: number;
}

/**
 * Output of `GameDef.finalizeMatch`: the next accumulator, plus an optional
 * per-seat delta to add to the summed cumulative (e.g. the Spades −100-per-10-
 * bags penalty).
 */
export interface FinalizeMatchResult {
  readonly aux: MatchAux;
  readonly scoreDelta?: SeatTuple<number>;
  /**
   * The match winners, for a game that ends by something other than a score
   * target (Knockout Whist: the last seat standing). Absent: the target rule.
   * `null`: the match is not over, whatever the scores say (Pitch: a side
   * past the target still has to make a bid to go out).
   */
  readonly winners?: readonly SeatIndex[] | null;
}

// ─── Moves ──────────────────────────────────────────────────────────────────

export type Move =
  | {
      readonly kind: 'bid';
      readonly seat: SeatIndex;
      readonly bid: Bid;
      /**
       * A seat still offered a blind bid (`HandState.blind.open`) answers with
       * one of these and nothing else: `'declare'` bids blind (the engine
       * records the protocol's blind bid, whatever `bid` says), `'look'` turns
       * the cards over and leaves the seat on turn to bid normally.
       */
      readonly blind?: 'declare' | 'look';
    }
  | { readonly kind: 'call'; readonly seat: SeatIndex; readonly call: Call }
  | { readonly kind: 'trumpCall'; readonly seat: SeatIndex; readonly call: TrumpCall }
  | {
      readonly kind: 'passSelect';
      readonly seat: SeatIndex;
      readonly cards: readonly Card[];
      /** Bid-by-discard games that allow premiums (`PassingProtocol.premiums`): declare or reveal. */
      readonly premium?: Premium;
    }
  | {
      readonly kind: 'play';
      readonly seat: SeatIndex;
      readonly card: Card;
      /** A lead that names the suit to follow (`GameDef.namedLead`); absent, the engine takes the def's first choice. */
      readonly named?: Suit;
    }
  /** Co-operative briefing: take task `task` (its index in `coop.tasks`), naming `value` when the task asks for a number. */
  | { readonly kind: 'claim'; readonly seat: SeatIndex; readonly task: number; readonly value?: number }
  /**
   * Co-operative play: show `card` as a signal. In the briefing's signal step
   * the seat on turn answers with a card or with null (hold it for later);
   * during play a seat may send one on its own turn, before it plays.
   */
  | { readonly kind: 'signal'; readonly seat: SeatIndex; readonly card: Card | null }
  /**
   * Challenge a sealed bid (`GameDef.challenge`): the seat about to lead says
   * `target` bid `bid`. It stays on lead whatever the answer.
   */
  | { readonly kind: 'challenge'; readonly seat: SeatIndex; readonly target: SeatIndex; readonly bid: number };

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
  /** Cards dealt in all (the next undealt card is `deck[dealt]`). */
  readonly dealt: number;
  /** The match's cross-hand accumulator (`finalizeMatch`), for defs whose deal depends on it. */
  readonly aux?: MatchAux;
  /** The match's house rules, resolved (empty for a game that declares none). */
  readonly houseRules: HouseRules;
  /** The match's scores before this hand, and its target (Spades offers blind nil to a side well behind). */
  readonly scores: SeatTuple<number>;
  readonly targetScore: number;
}

export interface InitialHandState {
  readonly trump: Trump;
  readonly breakStatus: BreakStatus;
  readonly bids: BidsState;
  readonly phase: HandPhase;
  /** Five Hundred: the undealt cards set aside for the declarer (`HandState.kitty`). */
  readonly kitty?: readonly Card[];
  /** Blind bidding offered this hand (`HandState.blind`). */
  readonly blind?: BlindBidState;
  /** House rules the hand's own rules read after the deal (`HandState.houseRules`). */
  readonly houseRules?: HouseRules;
  /** The match scores going into the hand, for a def whose bots bid by them (`HandState.standing`). */
  readonly standing?: MatchStanding;
  /** A co-operative hand's tasks and signal allowances (`HandState.coop`). */
  readonly coop?: CoopState;
}

/** Where the match stood when a hand was dealt: public, like the scoreboard. */
/**
 * How a seat likes to value a result, where a def's `seatReward` leaves room
 * for taste (a bot's temperament, bots/types.ts). Absent: the tuned value.
 */
export interface RewardStyle {
  /** −1 plays its own hand, +1 goes after whoever is winning the match. */
  readonly aim?: number;
}

export interface MatchStanding {
  readonly scores: SeatTuple<number>;
  readonly target: number;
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
}

export interface FirstLeaderContext {
  readonly hands: SeatTuple<readonly Card[]>;
  readonly dealer: SeatIndex;
  /** The resolved contract, for declarer-relative rules (Bridge); null otherwise. */
  readonly contract: Contract | null;
  /** The seat that made or named trump this hand (Euchre, Knockout Whist); null otherwise. */
  readonly maker?: SeatIndex | null;
  /**
   * At the deal only (a hand that starts straight in `playing`): the match's
   * cross-hand accumulator, for a leader that depends on the last hand
   * (Knockout Whist's namer leads a hand whose trump was turned).
   */
  readonly aux?: MatchAux;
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
  readonly payoff: (tricks: number, bid: number, houseRules?: HouseRules) => number;
  /**
   * Blind bidding: the bid a seat makes when it bids before looking (Spades:
   * 0, a blind nil). The def's `initialHandState` says who is offered it
   * (`InitialHandState.blind`); the engine does the rest.
   */
  readonly blind?: { readonly bid: number };
  /**
   * Sealed bids (Under the Rose): each seat's bid is written down, not said.
   * The engine marks every bid secret from the deal (`HandState.hiddenBids`),
   * so a seat is sent only its own until a seal is broken or the hand is scored.
   */
  readonly sealed?: true;
};

export interface PassingProtocol {
  readonly passSize: number;
  /** `state` is given when the pass follows the bidding (Spades: only after a blind nil). */
  readonly direction: (handNumber: number, state?: HandState) => PassDirection;
  /**
   * Which seats pass, when not every seat does (Spades: a blind nil bidder
   * and its partner). The others are committed with nothing from the start.
   */
  readonly passers?: (state: HandState) => SeatTuple<boolean>;
  /**
   * A sound default selection for `seat`, for a pass whose right cards depend
   * on the seat's part in it (Spades: the nil bidder sheds its highest cards,
   * the partner gives its lowest). Bots use it in place of their own
   * `choosePass`, which is written for Hearts.
   */
  readonly suggest?: (state: HandState, seat: SeatIndex) => readonly Card[];
  /**
   * Bid-by-discard (direction `'discard'`): the bid a set of discards encodes
   * (Ninety-Nine: ♦ 0, ♠ 1, ♥ 2, ♣ 3 each). Required for that direction; the
   * engine stamps each seat's bid from it when the discards resolve.
   */
  readonly bidOf?: (cards: readonly Card[]) => number;
  /** Bid-by-discard: a seat may declare or reveal with its discard. */
  readonly premiums?: boolean;
  /**
   * Another round of passing follows the swap just made (Pinochle: the
   * bidder's partner passes four across, then the bidder passes four back).
   * Asked after each swap with the swapped state, whose `passLog` says who
   * has passed; `passers` then names the next round's seats.
   */
  readonly again?: (state: HandState) => boolean;
}

/** The auction phase, named for protocol signatures. */
export type AuctionPhase = Extract<HandPhase, { kind: 'auction' }>;
export type TrumpSelectionPhase = Extract<HandPhase, { kind: 'trumpSelection' }>;
export type BriefingPhase = Extract<HandPhase, { kind: 'briefing' }>;

/**
 * Multi-round auction protocol (Bridge). Mirrors the optional `bidding?`/
 * `passing?` seams: the engine asks the def these questions and never names
 * Bridge. Backed by the pure validator in modules/auction.ts.
 */
export interface AuctionProtocol {
  /** Whose call opens the auction (Bridge: the dealer). */
  readonly firstCaller: (ctx: { dealer: SeatIndex }) => SeatIndex;
  /**
   * Is `call` legal given the auction so far and the caller's partnership
   * (0|1)? `houseRules` is the hand's resolved house rules, for a protocol
   * with a bidding option (Pitch: whether the dealer may steal the bid).
   */
  readonly isLegalCall: (phase: AuctionPhase, call: Call, callerSide: 0 | 1, houseRules?: HouseRules) => boolean;
  /**
   * How the picker and the auction record print a bid (Pitch: "3", "Smudge").
   * Absent: level and strain, as Bridge writes them.
   */
  readonly bidLabel?: (call: Extract<Call, { kind: 'bid' }>) => string;
  /** Has the auction ended (3 passes after a bid, or 4 opening passes)? */
  readonly isComplete: (phase: AuctionPhase) => boolean;
  /** Resolve the final contract (incl. declarer/dummy), or null if passed out. */
  readonly deriveContract: (calls: readonly SeatedCall[], partnerships: Partnerships) => Contract | null;
  /**
   * Every call the game has, in display order (pass first): what the UI's
   * picker lays out and the random bot draws from, each filtered through
   * `isLegalCall`. Absent: Bridge's (pass, double, redouble, 1♣ … 7NT).
   */
  readonly calls?: readonly Call[];
  /**
   * Who calls after `phase` (Five Hundred: a seat that has passed is out of
   * the auction and skipped). Absent: the next seat clockwise.
   */
  readonly nextCaller?: (phase: AuctionPhase) => SeatIndex;
  /**
   * What a bid means under the game's rules, for the picker's preview (Five
   * Hundred: what it is worth). The auction record shows the same words under
   * every seat's bid, an opponent's too, so they name "the bidder" and never
   * "you". Absent: the Bridge explainer, which describes the call under the
   * partnership's bidding system.
   */
  readonly describeBid?: (call: Extract<Call, { kind: 'bid' }>, hand?: readonly Card[]) => string;
  /**
   * What the caller's own cards are worth to the auction, in a line for the
   * picker (Pinochle: the meld they hold with each suit as trumps). Absent: nothing.
   */
  readonly handNote?: (hand: readonly Card[]) => string;
  /**
   * How many tricks the contract needs, out of how many in the hand (Five
   * Hundred: the level itself, of 10). Absent: Bridge's book of six plus the
   * level, of 13. Read through `contractTricks`.
   */
  readonly contractTricks?: (contract: Pick<Contract, 'level' | 'misere'>) => { readonly need: number; readonly of: number };
  /**
   * The bid leaves something for its winner to say before play (Bid Whist):
   * the trump suit after a bid with a `direction`, the direction after a
   * no-trump bid. The engine asks for it in a `trumpSelection` step (`namer`),
   * then runs the kitty exchange if the def sequences one.
   */
  readonly declarerNames?: true;
  /**
   * With `declarerNames`: the winner takes the kitty and discards first, and
   * names trumps with those cards in hand (Rook's nest). Absent: the naming
   * comes first (Bid Whist).
   */
  readonly kittyBeforeNaming?: true;
  /**
   * How a won contract is printed once its winner has said the rest (Bid
   * Whist: "4♠ uptown", "5 no trump, downtown"). Absent: `bidLabel` of the
   * bid, else level and strain.
   */
  readonly contractLabel?: (contract: Contract) => string;
  /** What the game calls the seat that won the bidding ("bidder"). Absent: "declarer". */
  readonly declarerWord?: string;
  /**
   * The bid is only a number and its winner announces the game afterwards
   * (Skat): the engine opens a `trumpSelection` step that `names: 'game'`,
   * where the declarer may first take the kitty (modules/declaration.ts).
   */
  readonly declarerDeclares?: true;
  /**
   * A bid at the standing number is an answer to it, "hold", not a new bid
   * (Skat: the seat bid to says it would play at that number too). The table
   * prints such a call as "Hold".
   */
  readonly holds?: boolean;
  /**
   * A hand nobody bid on is played all the same, every seat for itself with
   * no contract (Skat's Ramsch house rule). Absent or false: it is scored as
   * it stands.
   */
  readonly passedOutPlays?: (houseRules: HouseRules | undefined) => boolean;
  /**
   * After the declarer names the game (`declarerDeclares`), may the defenders
   * double it, and the declarer double back (Skat's Kontra and Re, a house
   * rule)? The hand's score is then twice or four times what the game came to.
   */
  readonly challenge?: (houseRules: HouseRules | undefined) => boolean;
  /**
   * A seat that takes no part in the play of `contract` (Five Hundred: the
   * partner of a misère bidder). The engine sets its cards aside when the
   * auction closes and marks it out of the hand (`seatsInPlay`).
   */
  readonly sitsOut?: (contract: Contract) => SeatIndex | null;
  /**
   * A seat whose hand goes face up once the first trick has been played
   * (Five Hundred: an open misère bidder). Stamped as `exposedSeat`.
   */
  readonly exposedAfterFirstTrick?: (contract: Contract) => SeatIndex | null;
}

/**
 * Does the auction speak a bidding system (Bridge's Standard American or
 * Forcing 1♣), so that seats have bid cards and the call explainer applies?
 * A game whose bids mean only what its rules say (Five Hundred) gives its own
 * `describeBid` and has no system. Read this rather than `def.auction`: the
 * auction alone does not make a game Bridge.
 */
/** The card back that stands in for `seat`'s face-down card wherever its owner's secret must be kept (`HandState.faceDown`). */
export const faceDownBack = (seat: SeatIndex): Card => ({ suit: 'jester', rank: 0, id: `__placeholder-facedown-${seat}` });
/** Is this card a stand-in for one the viewer may not see? */
export const isCardBack = (card: Card): boolean => card.id.startsWith('__placeholder');

/** The id of the bot a table of this game seats by default (`BotHints.recommended`). */
export const recommendedBot = (def: Pick<GameDef, 'botHints'>): 'tactician' | 'forecaster' | 'strategist' => def.botHints.recommended ?? 'tactician';
/** The id of the bot the guided hand's coach asks (`BotHints.coach`, else the recommended bot). */
export const coachBot = (def: Pick<GameDef, 'botHints'>): 'tactician' | 'forecaster' | 'strategist' => def.botHints.coach ?? recommendedBot(def);

/**
 * The pairing an auction's protocol is asked about. A game with no fixed
 * sides (Skat: the high bidder against the other two) has none, and its
 * protocol ignores the argument; the cross-table pairing stands in.
 */
export const auctionPairs = (def: Pick<GameDef, 'partnerships'>): Partnerships => def.partnerships ?? CROSS_TABLE;

export function usesBiddingSystems(def: Pick<GameDef, 'auction'>): boolean {
  return def.auction !== undefined && def.auction.describeBid === undefined;
}

/**
 * Tricks the declaring side needs to make `contract`, and how many the
 * defenders need to set it (one more than the declarers can afford to lose).
 */
export function contractTricks(
  def: Pick<GameDef, 'auction'>,
  contract: Pick<Contract, 'level' | 'misere'>,
): { readonly need: number; readonly toSet: number } {
  const { need, of } = def.auction?.contractTricks?.(contract) ?? { need: 6 + contract.level, of: 13 };
  return { need, toSet: of - need + 1 };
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
   * authoritative source — never assume a particular hand size. A game whose
   * series depends on the match (Oh Hell's 10 → 1 → 10 against a shorter
   * 7 → 1 → 7, or a house rule that fixes the size) reads `shape`; absent, it
   * answers for a match at its defaults.
   */
  readonly handSize: (handNumber: number, shape?: MatchShape) => number;
  /**
   * Cards per seat for the next hand, when seats differ (Knockout Whist: 0
   * for a seat that is out, 1 for a seat on its dog's life). Absent: every
   * seat gets `handSize`. A seat dealt nothing sits the hand out: turn order
   * passes over it and tricks complete without it.
   */
  readonly dealSizes?: (match: MatchState, handSize: number) => SeatTuple<number>;
  /**
   * Players at the table: 3 or 4 (default 4). A three-player game
   * (Ninety-Nine) plays seats 0–2 and leaves seat 3 empty for the whole
   * match: it is dealt nothing, never deals, and drivers, the UI, the Lab and
   * remote rooms skip it. Read it through `playingSeats(def)`.
   */
  readonly seatCount?: SeatCount;
  /**
   * Other table sizes this game is played at, and the game at each (Oh Hell at
   * three to six). `forSeats(n)` returns a def of the same id with
   * `seatCount: n`, the same object each time. Read both through `atSeats`.
   */
  readonly seatOptions?: readonly SeatCount[];
  readonly forSeats?: (n: SeatCount) => GameDef;
  /**
   * Rules a table may switch per match (Settings → Game in local play; remote
   * rooms play the defaults). Read in the def's hooks through
   * `DealContext.houseRules`; resolved once by `makeMatch`.
   */
  readonly houseRules?: readonly HouseRule[];
  /**
   * House rules that go together as named levels of difficulty, easiest
   * first, for a table to choose by name before it starts (The Muted Horn:
   * Beginner, Standard, Expert). Each sets every rule it names; the level in
   * force is the first whose rules all stand as it sets them.
   */
  readonly levels?: readonly { readonly name: string; readonly says: string; readonly rules: Readonly<Record<string, boolean>> }[];

  readonly phaseSequence: readonly HandPhaseKind[];
  readonly bidding?: BiddingProtocol;
  /** Every hand is dealt face up and stays so (`HandState.openHands`). */
  readonly openHands?: true;
  /** Sealed bids may be challenged during play (`ChallengeProtocol`). */
  readonly challenge?: ChallengeProtocol;
  readonly passing?: PassingProtocol;
  /** Bridge: the multi-round auction protocol (used when phaseSequence has 'auction'). */
  readonly auction?: AuctionProtocol;
  /** Fixed partnership pairing for partnership games (Bridge, Spades): `[[0,2],[1,3]]`. */
  readonly partnerships?: Partnerships;
  /**
   * Which suit a card follows and wins as, and how cards rank inside a suit
   * (Euchre's bowers). Default `STANDARD_RANKING`: the printed suit and rank.
   * A game that supplies one also composes its follow-suit rule from
   * `mustFollowLeadWith(ranking)`; the engine's trick resolution reads it here.
   */
  readonly ranking?: CardRanking;
  /**
   * The pack's own names for its four suits, where they are not the French
   * ones: Rook's are colours (red, yellow, green, black). The engine never
   * reads it; the table and the text seat print cards with it.
   */
  readonly suitNames?: Readonly<Record<StandardSuit, string>>;
  /**
   * A ranking that depends on the hand (Bid Whist: the bid decides whether
   * the cards rank up or down, and whether the jokers are trumps or dead).
   * Wins over `ranking` when present. Read through `rankingOf`, never directly.
   */
  readonly rankingFor?: (hand: Pick<HandState, 'contract' | 'trump' | 'houseRules'>) => CardRanking;
  /**
   * A hand decided by the points in the cards a contract's declarer takes, not
   * by a number of tricks (Skat's 61 of 120): what a card counts, what the
   * declarer needs, and the pack's total. Null for a hand that is not such a
   * race (Skat's null game, a passed-out hand). Read by the hand summary's race.
   */
  readonly pointRace?: (hand: Pick<HandState, 'contract'>) => { readonly points: (card: Card) => number; readonly need: number; readonly total: number } | null;
  /**
   * Bridge: this board's per-partnership vulnerability as a function of the board
   * number (the 16-board duplicate cycle). Stamped onto HandState at deal time;
   * `partnerships[0]` is treated as N-S, `partnerships[1]` as E-W. Absent for
   * games without vulnerability.
   */
  readonly vulnerabilityForBoard?: (boardNumber: number) => { readonly ns: boolean; readonly ew: boolean };
  /**
   * Which seat is authorized to submit moves for `seat` (default: identity).
   * Bridge maps the dummy seat to the declarer once the contract is set, so the
   * declarer plays the dummy's cards. Consumed by the SERVER's authorization
   * check and the client/bot turn driver — NOT by the engine kernel (the engine
   * is submitter-agnostic; it only validates `currentPlayer === move.seat`).
   */
  readonly controllerForSeat?: (state: HandState, seat: SeatIndex) => SeatIndex;
  /**
   * The other table (Bridge teams): every hand is also played out by bots at
   * a second table under `def` (a raw-scoring sibling), and this def's scoring
   * compares the two (`HandState.reference`). `describe` labels the other
   * table's result for the hand summary. Drivers attach it after dealing;
   * the engine never plays it.
   */
  readonly referenceTable?: {
    readonly def: GameDef;
    readonly describe: (scored: HandState) => string;
    /**
     * How many other tables play the deal (default 1). With more than one,
     * the drivers play a field (each table with its own random stream and,
     * for auction games, its own mix of bidding styles) and the def's scoring
     * compares against all of them (`ReferenceResult.field`).
     */
    readonly fieldSize?: number;
  };

  /**
   * Put the shuffled pack in order before the deal, when a rule needs a card
   * kept in or out of the hands (The Muted Horn at a table of three: the one
   * card left over is never a Horn). Must return the same cards. Absent: the
   * pack is dealt as shuffled.
   */
  readonly arrangeDeck?: (deck: readonly Card[], dealt: number) => readonly Card[];
  readonly initialHandState: (ctx: DealContext) => InitialHandState;
  /**
   * A co-operative game: the table wins or loses each hand together
   * (`CoopProtocol`). The hand opens in the `briefing` phase, carries its
   * tasks on `HandState.coop`, and ends as soon as they are settled.
   */
  readonly coop?: CoopProtocol;
  /**
   * The match's cross-hand accumulator before the first hand, for a def whose
   * first deal reads it (The Muted Horn: which lot the table starts on).
   * `makeMatch` takes a caller's own in its place.
   */
  readonly initialAux?: MatchAux;
  /**
   * The kitty's cards count in the scoring (Skat: the skat's card points are
   * the declarer's), so a sampled world must hold them: determinization puts
   * the cards no hand holds there, unless the viewer took the kitty itself
   * (`HandState.kittySeenBy`), and the projection shows that seat its discards.
   */
  readonly kittyCounts?: true;
  /**
   * What each seat lays face up when play is about to start (Pinochle's
   * meld), from the hands as they then are. The engine stamps the answer on
   * the hand (`HandState.melds`); the def's scoring reads it from there.
   */
  readonly meld?: (state: HandState) => SeatTuple<MeldShow>;
  /**
   * With the melds on the table, is the hand already decided (Pinochle: a
   * bid that the meld and every point in the tricks cannot reach)? Then it
   * is scored as it stands and no card is played.
   */
  readonly settledBeforePlay?: (state: HandState) => boolean;
  /**
   * After a completed trick, is the hand decided beyond recall (Skat: a null
   * whose declarer took a trick, an announced schwarz that lost one)? Then
   * it is scored as it stands, with the cards still in hand unplayed. Asked
   * with the trick already in `completedTricks` and `wonCards`.
   */
  readonly settledInPlay?: (state: HandState) => boolean;
  readonly legalMoves: LegalMoveRule;
  /**
   * A card whose lead names the suit the others must follow (Five Hundred's
   * joker at no-trumps): the suits `seat` may name by leading `card` now,
   * best first, or null when the card names nothing. The engine records the
   * named suit as the trick's lead suit; a play that names none gets the
   * first. Whether the card may be led at all is `legalMoves`' business.
   */
  readonly namedLead?: (state: HandState, seat: SeatIndex, card: Card) => readonly Suit[] | null;
  readonly onCardPlayed: (ctx: OnCardPlayedContext) => OnCardPlayedResult;
  readonly firstLeader: (ctx: FirstLeaderContext) => SeatIndex;

  readonly scoring: ScoringPipeline;

  /**
   * Optional cross-hand match hook, run by `finalizeHand` AFTER the per-hand
   * scores are summed into the cumulative. Lets a game accumulate state across
   * hands (Spades sandbags) and adjust the cumulative (the −100-per-10-bags
   * penalty) via a per-seat `scoreDelta`. Pure. Absent for games with no
   * cross-hand state, so their `MatchState.aux` stays undefined and the fold is
   * the plain sum — byte-identical to before this seam existed.
   */
  readonly finalizeMatch?: (ctx: FinalizeMatchContext) => FinalizeMatchResult;

  readonly defaultTargetScore: number;
  /**
   * 'hands': the target counts hands, not points (Duplicate Bridge (IMPs): a match of
   * 8, 16 or 24 boards). The match ends after that many hands and the top
   * cumulative score wins (a tie co-wins). Absent: first to the target score.
   */
  readonly matchLength?: 'hands';
  /**
   * One line on what a target choice means, for a game where the number alone
   * does not say (Oh Hell: "19 hands: ten cards down to one and back up").
   * Shown under the target buttons in Settings.
   */
  readonly describeMatchLength?: (shape: MatchShape) => string;
  /** Target choices in Settings. Empty: the match does not end on a score (`finalizeMatch.winners` ends it). */
  readonly targetScorePresets: readonly number[];

  /** Match winner: lowest cumulative score (Hearts) or highest. */
  readonly lowScoreWins: boolean;

  /**
   * Bot-specific hints. Tactician, Saboteur, and Specialist read `tacticianStyle`;
   * Forecaster and Strategist read the reward fields (via bots/reward.ts), and the
   * Strategist also reads `useDoubleDummy`. The engine itself consumes none of them.
   */
  readonly botHints: BotHints;
}

/**
 * Per-game bot hints. The engine doesn't consume these — only bots do.
 * Grouped so the def's main interface stays focused on rules; new bots
 * that need new hints can extend this without bloating GameDef.
 */
export interface BotHints {
  /**
   * Blind bidding (`BiddingProtocol.blind`): a bot offered a blind bid makes
   * it when its side trails by at least this much, and looks at its cards
   * otherwise. Absent: a bot always looks.
   */
  readonly blindBidWhenBehind?: number;
  /**
   * MCTS reward normalization. UCB1 divides per-child mean by this to keep
   * the exploit term in [0,1]. For lowScoreWins games this is the maximum
   * possible avoided-points (e.g. Hearts = 26). For negative-payoff games
   * (Wizard), this is the *span*: maxPositive − minNegative + the shift.
   * Games with a bid/trick payoff formula can derive it via
   * `bidPayoffRange(payoff, handSize)` in modules/scoring.ts (`scale = max − min`),
   * as Wizard does; the others hard-code the constant.
   */
  readonly mctsRewardScale: number;
  /**
   * Shift added to raw scores before UCB1 normalization so the range starts
   * at 0. Required for games where scores can go negative (Wizard).
   */
  readonly negativeScoreShift: number;
  /** Selects the right Tactician archetype for this game (see bots/styles.ts). */
  readonly tacticianStyle: TacticianStyle;
  /**
   * The bot that plays this game best at a pace a table can bear, by the
   * Arena's measurements (lab/bot-experiments.md): the one a table seats
   * unless told otherwise, alone or with friends, and the one the guided
   * hand's coach asks. Absent: the Tactician. Read it through `recommendedBot`.
   */
  readonly recommended?: 'forecaster' | 'strategist';
  /**
   * The bot the guided hand's coach asks, where the game's best bot would
   * teach the wrong thing first (Under the Rose: the expert seals a bid meant
   * to mislead four hands in ten; a first hand wants the plain one). Absent:
   * the recommended bot. Read it through `coachBot`.
   */
  readonly coach?: 'tactician';
  /**
   * Optional per-seat terminal reward for the search bots (Forecaster /
   * Strategist), overriding the default `handScores[seat]`. Partnership-contract
   * games (Bridge) supply a per-SIDE reward — making the contract vs going down
   * by N — so declarer and defenders optimize the contract outcome rather than
   * just their own seat's points. Pure function of the terminal (scoring) state.
   */
  readonly seatReward?: (state: HandState, seat: SeatIndex, style?: RewardStyle) => number;
  /**
   * When set, the Strategist plays cards with the double-dummy PIMC engine
   * (modules/doubleDummy.ts + bots/bridgePlay.ts) instead of IS-MCTS. Only the
   * standard-52, single-trump/No-Trump contract game (Bridge) sets this; the
   * solver is specialised to that shape. The auction still uses the shared
   * bidder, and IS-MCTS remains the default for every other game.
   */
  readonly useDoubleDummy?: boolean;
  /**
   * Which auction bidder the bots use (games with an `auction`). Absent:
   * 'bridge', the shared Bridge bidder (bots/bridgeBidder.ts).
   */
  readonly auctionStyle?: 'bridge' | 'fiveHundred' | 'pitch' | 'bidWhist' | 'pinochle' | 'rook' | 'skat';
  /**
   * The Forecaster chooses its auction call by playing the hand out on
   * sampled deals (pass against the lowest bid it may make), instead of
   * taking the shared heuristic bidder's call. For a short auction over a
   * short hand (Pitch), where the bid is most of the skill.
   */
  readonly searchCalls?: boolean;
  /**
   * The Random bot's auction: a pass or one of the lowest bids on offer, not
   * any legal call. For a game where a wild bid ends the match (Bid Whist: a
   * random 7 no trump loses 14 of the 7 points a game is played to).
   */
  readonly randomBidsLow?: boolean;
  /**
   * A point-avoidance game's own penalty cards: what `card` costs whoever
   * takes it this hand (Black Maria: hearts 1, A♠ 7, K♠ 10, Q♠ 13, or the
   * table's house rule). When set, the heuristic bots play and pass by it
   * (bots/penaltyAvoidance.ts) instead of assuming Hearts' queen and hearts.
   */
  readonly cardPenalty?: (card: Card, state: HandState) => number;
  /**
   * A point-avoidance game where taking every penalty card in a hand pays
   * this hand (Hearts' moon; Black Maria's house rule). When it answers true
   * the heuristic bots stop feeding a seat that holds every point so far, and
   * go on themselves when most of the points are already theirs (bots/moon.ts).
   */
  readonly takeAllPays?: (state: HandState) => boolean;
  /**
   * A point-avoidance game's prize card: what taking `card` is worth to its
   * taker this hand, in the game's points (Hearts with the jack of diamonds
   * house rule: 10 for the J♦). When it answers above zero the heuristic bots
   * keep the card and the higher cards of its suit, take a trick it is on,
   * and cash it once it is the best of its suit (bots/prize.ts).
   */
  readonly cardBonus?: (card: Card, state: HandState) => number;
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

/** The ranking in force in `hand`: the def's per-hand one, else its fixed one, else the printed cards. */
export function rankingOf(def: Pick<GameDef, 'ranking' | 'rankingFor'>, hand: Pick<HandState, 'contract' | 'trump' | 'houseRules'>): CardRanking {
  return def.rankingFor?.(hand) ?? def.ranking ?? STANDARD_RANKING;
}

/** Table sizes a game offers: its own, and any `seatOptions`. */
export const seatChoices = (def: GameDef): readonly SeatCount[] => def.seatOptions ?? [def.seatCount ?? 4];

/** The game at a table of `n` players; the def itself when that is its size or it offers no other. */
export const atSeats = (def: GameDef, n: number | undefined): GameDef =>
  n === undefined || n === (def.seatCount ?? 4) || !def.forSeats || !def.seatOptions?.includes(n as SeatCount) ? def : def.forSeats(n as SeatCount);
