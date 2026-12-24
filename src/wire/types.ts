// Wire format for server-authoritative multiplayer (STAGE3_PROTOCOL.md).
//
// Trust model: server runs the engine. Clients send `Move`; server validates,
// applies, broadcasts a *projected* view (the client never sees other seats'
// hands). The transport (WebSocket / RTC / etc.) is a separate layer — this
// module specifies SHAPE, not bytes-on-the-wire.
//
// Versioning: WIRE_VERSION is bumped on incompatible changes. Both parties
// include it in their first message; a mismatch aborts the session cleanly.

import type {
  ActiveTrick,
  AuctionPhase,
  Bid,
  BidsState,
  BriefingPhase,
  BreakStatus,
  Card,
  CompletedTrick,
  Contract,
  Challenge,
  CoopState,
  HandScoreResult,
  HouseRules,
  MatchStanding,
  MatchAux,
  MeldShow,
  Move,
  PassDirection,
  PassRecord,
  PremiumBid,
  SeatedCall,
  SeatIndex,
  SeatTuple,
  Trump,
  TrumpSelectionPhase,
  BlindBidState,
} from '../core/types.js';
export type { ActiveTrick };

/**
 * Per-partnership vulnerability for the current board (Bridge), from the
 * standard 16-board duplicate cycle. Carried on every view so the UI badge can
 * render it.
 */
export interface Vulnerability {
  readonly ns: boolean;
  readonly ew: boolean;
}

/**
 * Current wire-format version.
 *
 * History:
 *   1 — initial: join / leave / move / ping; welcome / state / error / pong /
 *       matchOver. PlayerView with implicit seat.
 *   2 — added rejoin + spectate; welcome/state carry a discriminated `view`
 *       (PlayerView | SpectatorView | null) instead of `hand`; welcome seat
 *       is nullable for spectators; welcome.resumed flags reconnections.
 *       (Later additive: per-seat `presence` on welcome/state.)
 *   3 — the 3.0.0 hardening release: `abandon` (any seated player ends the
 *       match for everyone), `matchOver.reason` (+ `abandonedBy`), a
 *       mid-match `leave` keeps the seat for a stand-in instead of freeing
 *       it, and `playerId` / `displayName` are capped at
 *       `MAX_IDENTITY_LENGTH` characters. (Later additive: per-seat
 *       `seatNames` on welcome/state, and `displayName` on `rejoin`, so a
 *       rename is a handshake away.)
 *   4 — Euchre (ROADMAP 6): a `trumpSelection` phase kind on every view, the
 *       `trumpCall` move, and `maker` on the views. A v3 client cannot render
 *       the new phase, so there is no shim (the handshake says reload, as
 *       for v2 → v3).
 *   5 — Knockout Whist (W6): a new game id, `seatsInPlay` on the views, and
 *       the trump-selection phase's `namer` (one seat names any suit). A v4
 *       client cannot follow a hand that seats sit out, so it reloads.
 *   6 — Ninety-Nine: a three-player game id (seat 3 an empty chair), the
 *       passing direction 'discard' with a `premium` on `passSelect`, and on
 *       the views `hiddenBids`, `discards` (masked per viewer) and `premium`;
 *       `bids` are masked for a seat whose bid is secret. A v5 client cannot
 *       play a hidden-bid hand, so it reloads.
 *   7 — Five Hundred: a new game id, the joker (`suit: 'joker'`), bid levels
 *       up to 10, `contract.noDummy`, and the trump-selection phase's
 *       `discards` (the declarer's kitty exchange). A v6 client cannot draw
 *       the joker or bid above 7, so it reloads.
 *   v8: take-backs with consent (the 3.1 redesign): `takeBackRequest` and
 *       `takeBackAnswer` from the client, an optional `takeBack` on `state`
 *       and `welcome`, the `take-back-unavailable` error. A v7 server would
 *       reject the new messages, so a v7 client reloads.
 *   v9: Black Maria: a new game id, a pass that steps over the empty chair
 *       of a three-player table, and an optional `houseRules` on the hand
 *       views (the rules a hand's play and scoring read). A v8 client does
 *       not know the game, so it reloads.
 *   v10: the canonical-rules review (2026-12-07). Several games' default rules
 *       changed under the same game id (Whist is a partnership game; Oh Hell
 *       and Wizard are series of hands of changing size, Wizard's dealer
 *       names trump on a turned Wizard; Hearts, Spades, Knockout Whist, Five
 *       Hundred and Sloppy Seconds follow), and `cutthroatWhist`,
 *       `romanianWhist` and `contractWhist` are new game ids. Spades' blind nil
 *       adds an optional `blind` to the bid move and to the views (a seat
 *       that has not looked is sent an empty hand). Five Hundred's misère
 *       adds an optional `misere` to a bid call, the standing bid and the
 *       contract, and its joker lead an optional `named` suit to the play
 *       move. A v9 client would
 *       score and size these hands by the old rules, so it reloads.
 *   v11: Pitch: a new game id, and an optional `standing` (the match scores
 *       at the deal) on the hand views. A v10 client does not know the game,
 *       so it reloads.
 *   v12: Bid Whist: a new game id; `direction` on a bid and on the contract
 *       (and `trumpToName` while the suit is unnamed), a `direction` trump
 *       call, and `names` / `kittyNext` on the trump-selection phase. A v11
 *       client does not know the game, so it reloads.
 *   v13: Pinochle: a new game id; a bid's `level` is any whole number up to
 *       1000 (the points bid); `melds` on the hand views (what each seat laid
 *       down before the first lead) and `passesToMe` on a seated view (the
 *       cards a partner passed across, while the answering pass is owed). A v12 client does not know the game,
 *       so it reloads.
 *   v14: choosing chairs: `sit` and `start` from the client, `seating` on
 *       `welcome` and `state`, a second `welcome` when a chair changes, and
 *       the `seating-closed` / `table-not-full` errors. A table two people
 *       share waits for `start`, which a v13 client cannot send: it reloads.
 *   v15: Rook: a new game id, and `kitty` on the hand views (how many cards
 *       lie in the kitty; the cards themselves only for the declarer who
 *       laid them away). A v14 client does not know the game, so it reloads.
 *   v16: Skat: a new game id; the `takeKitty`, `declare`, `double` and
 *       `redouble` trump calls, `names: 'game'` and `challenge` on the
 *       trump-selection phase, `declared` on the contract, and on the hand
 *       views `kittySeenBy` (who picked the kitty up; public). `kitty.cards`
 *       now goes to that seat, so a declarer who plays from the hand as
 *       dealt is never sent it. A v15 client does not know the game, so it
 *       reloads.
 *   v17: The Muted Horn: a new game id; the `horn` suit; a `briefing` phase
 *       kind; `claim` and `signal` moves; `coop` on the hand views (a
 *       co-operative hand's tasks, signals and result, all public). A v16
 *       client does not know the game, so it reloads.
 *   v18: Euchre's lone hand: `alone` on the `orderUp` and `name` trump
 *       calls, and `loners` / `alone` on the trump-selection phase. The
 *       partner who sits out is `seatsInPlay` (v5). A v17 client would draw
 *       a lone hand with a seat that never plays, so it reloads.
 *   v19: Under the Rose: a new game id; the `challenge` move; on the hand
 *       views `hands` (every seat's cards, sent only when the hand is played
 *       face up) and `challenges` (public). A sealed bid is null in `bids`
 *       and in the bidding phase's own `bids` for every viewer but its owner
 *       (`hiddenBids`, v12, now also set from the deal). A v18 client does
 *       not know the game, so it reloads.
 *   v20: Under the Rose's face-down card: `faceDown` on the hand views (which
 *       seats still hold one) and `ownFaceDown` on a player's view (their
 *       own, by id); `hands` leaves each other seat's face-down card out. A
 *       v19 client would show a hand one card short, so it reloads.
 */
export const WIRE_VERSION = 20 as const;
export type WireVersion = typeof WIRE_VERSION;

/** Stable identifier for a connected player or spectator. Opaque to the server. */
export type PlayerId = string;

/** Longest `playerId` / `displayName` the schema accepts (wire v3). */
export const MAX_IDENTITY_LENGTH = 64;

// ─── Projected phases ───────────────────────────────────────────────────────
//
// Two slight divergences from engine HandPhase:
//
//  - During `passing`, a seated player sees their own selection in full and
//    others as 'awaiting' / 'committed'. A spectator sees every seat as
//    'awaiting' / 'committed' — they never see card contents.
//  - All other phases pass through verbatim.

export type PassSelectionView =
  | { readonly state: 'awaiting' }
  | { readonly state: 'committed' }
  | { readonly state: 'visible'; readonly cards: readonly Card[] };

/**
 * Spectator-side narrowing of PassSelectionView. Spectators never see
 * another player's card contents, so `state: 'visible'` is unrepresentable.
 * The type system enforces what the runtime invariant guarantees.
 */
export type SpectatorPassSelection =
  | { readonly state: 'awaiting' }
  | { readonly state: 'committed' };

/** Seated player's view of the current phase. */
export type ProjectedPhase =
  | {
      readonly kind: 'bidding';
      readonly bidder: SeatIndex;
      readonly bids: BidsState;
      readonly hookForbidden: Bid | null;
    }
  // Bridge's auction is fully public — projected verbatim, no per-viewer masking.
  | AuctionPhase
  // Euchre's trump selection is fully public too (the turned card is `trump.flippedCard`).
  | TrumpSelectionPhase
  // A co-operative briefing (claims, then signals) is public as well.
  | BriefingPhase
  | {
      readonly kind: 'passing';
      readonly direction: PassDirection;
      readonly selections: SeatTuple<PassSelectionView>;
    }
  | {
      readonly kind: 'playing';
      readonly trick: ActiveTrick;
      readonly currentPlayer: SeatIndex;
      readonly tricksPlayed: number;
    }
  | { readonly kind: 'scoring'; readonly result: HandScoreResult };

/**
 * Spectator's view of the current phase. Identical to ProjectedPhase
 * except passing selections cannot be `state: 'visible'` — spectators
 * never see card contents. Encoded in the type system via
 * `SpectatorPassSelection` so consumers don't have to handle the
 * impossible-for-spectators 'visible' case.
 */
export type SpectatorPhase =
  | {
      readonly kind: 'bidding';
      readonly bidder: SeatIndex;
      readonly bids: BidsState;
      readonly hookForbidden: Bid | null;
    }
  // Bridge's auction is fully public — projected verbatim, no per-viewer masking.
  | AuctionPhase
  // Euchre's trump selection is fully public too (the turned card is `trump.flippedCard`).
  | TrumpSelectionPhase
  // A co-operative briefing (claims, then signals) is public as well.
  | BriefingPhase
  | {
      readonly kind: 'passing';
      readonly direction: PassDirection;
      readonly selections: SeatTuple<SpectatorPassSelection>;
    }
  | {
      readonly kind: 'playing';
      readonly trick: ActiveTrick;
      readonly currentPlayer: SeatIndex;
      readonly tricksPlayed: number;
    }
  | { readonly kind: 'scoring'; readonly result: HandScoreResult };

// ─── Views ──────────────────────────────────────────────────────────────────

/** A pass made to the viewing seat: the sender and the cards (now in the viewer's hand). */
export interface IncomingPass {
  readonly from: SeatIndex;
  readonly cards: readonly Card[];
}

/** A seated player's view: own hand visible, others' contents hidden. */
export interface PlayerView {
  readonly kind: 'seated';
  readonly handNumber: number;
  readonly dealer: SeatIndex;
  /** This player's seat assignment. */
  readonly seat: SeatIndex;

  /** This player's own hand. */
  readonly hand: readonly Card[];
  /** Card counts for every seat — public information. */
  readonly handSizes: SeatTuple<number>;
  /** Cards each seat has won from completed tricks. Public information. */
  readonly wonCards: SeatTuple<readonly Card[]>;

  readonly trump: Trump;
  readonly breakStatus: BreakStatus;
  readonly completedTricks: readonly CompletedTrick[];

  readonly bids: BidsState;

  // ── Bridge (null/empty for every other game) ──
  /** The resolved contract once the auction closes; null during the auction/other games. */
  readonly contract: Contract | null;
  /** Euchre: the seat that made trump once selection ends; null before, and for other games. (Additive.) */
  readonly maker?: SeatIndex | null;
  /** Knockout Whist: who was dealt into this hand; absent when every seat plays. */
  readonly seatsInPlay?: SeatTuple<boolean>;
  /** The table's house rules, when any is on (wire v9); public. */
  readonly houseRules?: HouseRules;
  /** Blind bidding offered this hand (Spades’ blind nil, wire v10); public. A seat still `open` is sent an empty `hand`. */
  readonly blind?: BlindBidState;
  /** The match scores and target when the hand was dealt (a def whose bots bid by them); absent otherwise. */
  readonly standing?: MatchStanding;
  /** Bid-by-discard (Ninety-Nine): whose bids are still secret (public flags). `bids` is null for those seats, except your own. */
  readonly hiddenBids?: SeatTuple<boolean>;
  /** Bid-by-discard: bid-cards you may see — your own, the declarer's or revealer's, and everyone's once the hand is scored; null otherwise. */
  readonly discards?: SeatTuple<readonly Card[] | null>;
  /** Bid-by-discard: the premium (declare / reveal) that stood this hand, or null. */
  readonly premium?: PremiumBid | null;
  /**
   * Every seat's cards, sent only when the hand is played face up (Under the
   * Rose, wire v19): the whole table is open, so this hides nothing.
   */
  readonly hands?: SeatTuple<readonly Card[]>;
  /** Which seats still hold a card face down (wire v20). Such a card is left out of `hands` for every seat but the viewer's own. */
  readonly faceDown?: SeatTuple<boolean>;
  /** The viewer's own face-down card, by id, while they hold it (wire v20). */
  readonly ownFaceDown?: string;
  /** The challenges of sealed bids made this hand (wire v19); public. */
  readonly challenges?: readonly Challenge[];
  /** The exposed dummy seat (after the opening lead); null until then. */
  readonly dummySeat: SeatIndex | null;
  /**
   * The dummy's full hand, revealed to EVERY viewer after the opening lead —
   * the single sanctioned relaxation of hidden-hand hiding. null until exposed.
   */
  readonly dummyHand: readonly Card[] | null;
  /**
   * The completed auction, public to every viewer, so the UI can show who bid
   * what for the rest of the hand. Empty during the auction (read `phase.calls`
   * live) and for non-auction games.
   */
  readonly auctionRecord: readonly SeatedCall[];
  readonly vulnerability: Vulnerability;
  /**
   * Hearts: THIS seat's own completed pass — to whom and which cards — after
   * the swap (C9). The viewer's own information, so it leaks nothing; another
   * seat's pass never appears. Lets a remote bot's determinization seat the
   * cards it passed, as a local one does. Absent otherwise (and from a server
   * that predates it: an additive field, no wire bump).
   */
  readonly ownPass?: PassRecord;
  /**
   * Passes made to THIS seat (wire v13): who sent which cards. They are in
   * the viewer's own hand, so nothing leaks; the table can show a player what
   * their partner sent (Pinochle). Sent only while a pass is still to be made
   * in answer; absent otherwise.
   */
  readonly passesToMe?: readonly IncomingPass[];
  /** What every seat laid down before the first lead (Pinochle's meld, wire v13); public. */
  readonly melds?: SeatTuple<MeldShow>;
  /**
   * The kitty (Five Hundred, Bid Whist, Rook's nest, Skat's skat): how many
   * cards lie in it, and the cards for the one viewer who may see them: the
   * seat that picked it up (they are its own discards).
   */
  readonly kitty?: { readonly count: number; readonly cards?: readonly Card[] };
  /** Who picked the kitty up (wire v16); public. Absent while nobody has. */
  readonly kittySeenBy?: SeatIndex;
  /** A co-operative hand's tasks, signals and result (The Muted Horn, wire v17); public. */
  readonly coop?: CoopState;

  readonly phase: ProjectedPhase;
}

/**
 * Read-only spectator view: identical to PlayerView except no seat assignment
 * and no hand contents (spectators see only public information).
 */
export interface SpectatorView {
  readonly kind: 'spectator';
  readonly handNumber: number;
  readonly dealer: SeatIndex;

  /** Card counts for every seat — public information. */
  readonly handSizes: SeatTuple<number>;
  /** Cards each seat has won from completed tricks. Public information. */
  readonly wonCards: SeatTuple<readonly Card[]>;

  readonly trump: Trump;
  readonly breakStatus: BreakStatus;
  readonly completedTricks: readonly CompletedTrick[];

  readonly bids: BidsState;

  // ── Bridge: the auction and the exposed dummy are public to spectators too ──
  readonly contract: Contract | null;
  /** Euchre: the seat that made trump once selection ends (additive). */
  readonly maker?: SeatIndex | null;
  /** Knockout Whist: who was dealt into this hand (absent when every seat plays). */
  readonly seatsInPlay?: SeatTuple<boolean>;
  /** The table's house rules, when any is on (wire v9); public. */
  readonly houseRules?: HouseRules;
  /** Blind bidding offered this hand (Spades’ blind nil, wire v10); public. A seat still `open` is sent an empty `hand`. */
  readonly blind?: BlindBidState;
  readonly standing?: MatchStanding;
  /** What every seat laid down before the first lead (Pinochle's meld, wire v13); public. */
  readonly melds?: SeatTuple<MeldShow>;
  /**
   * The kitty (Five Hundred, Bid Whist, Rook's nest, Skat's skat): how many
   * cards lie in it, and the cards for the one viewer who may see them: the
   * seat that picked it up (they are its own discards).
   */
  readonly kitty?: { readonly count: number; readonly cards?: readonly Card[] };
  /** Who picked the kitty up (wire v16); public. Absent while nobody has. */
  readonly kittySeenBy?: SeatIndex;
  /** A co-operative hand's tasks, signals and result (The Muted Horn, wire v17); public. */
  readonly coop?: CoopState;
  /** Bid-by-discard: whose bids are still secret; `bids` and `discards` are null for those seats. */
  readonly hiddenBids?: SeatTuple<boolean>;
  readonly discards?: SeatTuple<readonly Card[] | null>;
  readonly premium?: PremiumBid | null;
  /** Every seat's cards, when the hand is played face up (wire v19). */
  readonly hands?: SeatTuple<readonly Card[]>;
  /** Which seats still hold a card face down (wire v20); a spectator is shown none of them. */
  readonly faceDown?: SeatTuple<boolean>;
  /** The challenges of sealed bids made this hand (wire v19); public. */
  readonly challenges?: readonly Challenge[];
  readonly dummySeat: SeatIndex | null;
  readonly dummyHand: readonly Card[] | null;
  /** The completed auction — public to spectators too. Empty during the auction. */
  readonly auctionRecord: readonly SeatedCall[];
  readonly vulnerability: Vulnerability;

  readonly phase: SpectatorPhase;
}

/** Either kind of view; carried by `welcome` / `state`. */
export type AnyView = PlayerView | SpectatorView;

// ─── Match-level view ───────────────────────────────────────────────────────

export interface MatchView {
  readonly defId: string;
  readonly targetScore: number;
  readonly cumulativeScores: SeatTuple<number>;
  readonly handNumber: number;
  readonly dealer: SeatIndex;
  readonly winners: readonly SeatIndex[] | null;
  /** Cross-hand accumulator (Spades sandbag counts); public, display-only. */
  readonly aux?: MatchAux;
  /** The house rules the room plays (additive in v7; absent for a game with none). Public. */
  readonly houseRules?: HouseRules;
}

// ─── Client → Server messages ───────────────────────────────────────────────

/** Client joins a match. Server responds with `welcome` (seat assignment). */
export interface ClientJoin {
  readonly kind: 'join';
  readonly wireVersion: WireVersion;
  readonly playerId: PlayerId;
  readonly displayName?: string;
}

/**
 * Client reconnects after a transport drop. The server must already have
 * `playerId` bound to a seat (i.e. the player had `join`-ed earlier and the
 * binding wasn't released by a `leave`). Server replies with `welcome`
 * carrying `resumed: true` and the current state for this seat.
 *
 * `lastStateVersion` is the most recent `stateVersion` the client saw. The
 * server uses this as a hint (logging / future diff-resume); the welcome
 * itself always carries the full current state.
 */
export interface ClientRejoin {
  readonly kind: 'rejoin';
  readonly wireVersion: WireVersion;
  readonly playerId: PlayerId;
  readonly lastStateVersion: number;
  /** A (new) display name for this seat; absent keeps the one the server has. */
  readonly displayName?: string;
}

/**
 * Client joins as a read-only spectator. Spectators don't consume a seat,
 * receive `state` pushes with a `SpectatorView` (no hand contents), and
 * cannot submit moves. The server may refuse spectators (policy) but the
 * reference server admits any number.
 */
export interface ClientSpectate {
  readonly kind: 'spectate';
  readonly wireVersion: WireVersion;
  readonly playerId: PlayerId;
  readonly displayName?: string;
}

/**
 * Client signals it's leaving. Before the first deal, or once the match is
 * over, the server releases the seat. Mid-match (wire v3) the seat is NOT
 * freed — three other players are mid-hand — and the host's seat steward
 * hands it to a stand-in bot at once; the same `playerId` coming back later
 * supersedes the stand-in, exactly as after a dropped connection.
 */
export interface ClientLeave {
  readonly kind: 'leave';
  readonly playerId: PlayerId;
}

/**
 * Any seated player ends the match for everyone (wire v3). The server
 * concludes it with no winners and broadcasts `state` then `matchOver` with
 * `reason: 'abandoned'`; a host that persists rooms forgets the record, so the
 * room URL can host a fresh match.
 */
export interface ClientAbandon {
  readonly kind: 'abandon';
  readonly playerId: PlayerId;
}

/** Client submits a move. */
export interface ClientMove {
  readonly kind: 'move';
  readonly playerId: PlayerId;
  /** Strictly-increasing sequence number per client. Server rejects out-of-order. */
  readonly seq: number;
  /**
   * Last `stateVersion` the client saw. Server rejects the move if the state
   * has advanced since then (the client is acting on stale state). Optimistic
   * concurrency control.
   */
  readonly basedOnStateVersion: number;
  readonly move: Move;
}

/**
 * Ask to take back your own last move this hand (wire v8). Every other
 * connected human must accept (`takeBackAnswer`) within
 * `TAKE_BACK_ANSWER_MS`; bots and empty seats accept. With nobody to ask it
 * applies at once. The rewind undoes every move made since, and is limited
 * to `TAKE_BACKS_PER_HAND` per player per hand; it never crosses a hand.
 */
export interface ClientTakeBackRequest {
  readonly kind: 'takeBackRequest';
  readonly playerId: PlayerId;
}

/** Accept or refuse the pending take-back (wire v8). One refusal cancels it. */
export interface ClientTakeBackAnswer {
  readonly kind: 'takeBackAnswer';
  readonly playerId: PlayerId;
  readonly accept: boolean;
}

/**
 * Take another chair before the first deal (wire v14). An open chair is
 * taken; a chair someone holds (a bot or a person) is swapped for the
 * sender's. Everyone whose seat changed gets a fresh `welcome` naming it.
 * Accepted only while the server reports `seating`.
 */
export interface ClientSit {
  readonly kind: 'sit';
  readonly playerId: PlayerId;
  readonly seat: SeatIndex;
}

/**
 * Deal the first hand (wire v14): any seated player, while the server
 * reports `seating`. At a full table the cards are dealt. At a table with
 * open chairs the host fills them with bots first, where `seating.fill` says
 * it can; otherwise the answer is `table-not-full`.
 */
export interface ClientStart {
  readonly kind: 'start';
  readonly playerId: PlayerId;
}

/** Heartbeat. Server should `pong` back. */
export interface ClientPing {
  readonly kind: 'ping';
  readonly playerId: PlayerId;
  readonly timestamp: number;
}

export type ClientMessage =
  | ClientJoin
  | ClientRejoin
  | ClientSpectate
  | ClientLeave
  | ClientAbandon
  | ClientMove
  | ClientTakeBackRequest
  | ClientTakeBackAnswer
  | ClientSit
  | ClientStart
  | ClientPing;

// ─── Server → Client messages ───────────────────────────────────────────────

/**
 * Who is behind a seat right now — public information, so every client
 * (spectators included) can show "Bob is away" or "a bot is standing in":
 *   - `connected`: a player whose transport is attached;
 *   - `away`: a player whose seat binding survives but whose transport has
 *     dropped (a `rejoin` will resume it; the host may hand the seat to a
 *     stand-in bot after a grace period);
 *   - `bot`: a server-side bot drives the seat — a fill bot, or a stand-in
 *     for an away player (whose return supersedes it);
 *   - `empty`: nobody is bound to the seat yet.
 * Never reveals hidden information: no ids, no hands.
 */
export type SeatPresence = 'connected' | 'away' | 'bot' | 'empty';

/**
 * Per-seat display names, as the server sanitized them
 * (`sanitizeDisplayName`): the name the seated player gave on `join` /
 * `rejoin`, or null for an unnamed human and an empty seat. A bot filling a
 * chair joins under a house regular's name (server/botFill.ts); one seated
 * without a name is null. Public (spectators get it too); never an id. A
 * stand-in bot playing an away
 * player's seat keeps that player's name — the `presence` chip says `bot`.
 */
export type SeatNames = SeatTuple<string | null>;

/** Take-backs a player may ask for in one hand (Jeff: "the last 4 plays"). */
export const TAKE_BACKS_PER_HAND = 4;
/** How long the other humans have to answer a take-back request. */
export const TAKE_BACK_ANSWER_MS = 15_000;

/**
 * Take-back status, public (wire v8): for each seat, whether its player can
 * ask now and how many asks the hand has left; and the request in progress,
 * if any — who asked and which seats have still to answer. `timeoutMs` is
 * the time left when this message was sent.
 */
export interface TakeBackStatus {
  readonly canRequest: SeatTuple<boolean>;
  readonly left: SeatTuple<number>;
  readonly pending: {
    readonly from: SeatIndex;
    readonly awaiting: readonly SeatIndex[];
    readonly timeoutMs: number;
  } | null;
}

/**
 * The table before its first deal, at a server that lets players choose
 * their chairs (wire v14). Present on `welcome` and `state` only while `sit`
 * and `start` are accepted: before the first hand is dealt.
 */
export interface SeatingStatus {
  /** Every chair is taken: `start` deals. */
  readonly full: boolean;
  /** `start` at a table with open chairs fills them with bots, then deals. */
  readonly fill: boolean;
}

/**
 * Server's response to `join`, `rejoin`, or `spectate`, and (wire v14) what a
 * player whose chair changed before the deal is sent. Assigns a seat
 * (or `null` for spectators) and sends initial state.
 */
export interface ServerWelcome {
  readonly kind: 'welcome';
  readonly wireVersion: WireVersion;
  /** Seat assignment, or null for spectators. */
  readonly seat: SeatIndex | null;
  readonly playerId: PlayerId;
  readonly stateVersion: number;
  /** True if the client reconnected (rejoin), false on fresh join/spectate. */
  readonly resumed: boolean;
  readonly match: MatchView;
  readonly view: AnyView | null;
  /**
   * Per-seat presence at the time of this message. Optional on the wire (it
   * arrived additively late in wire v2); the reference server always sends it.
   */
  readonly presence?: SeatTuple<SeatPresence>;
  /** Per-seat display names; optional on the wire (additive), the reference server always sends it. */
  readonly seatNames?: SeatNames;
  /** Take-backs (wire v8); the reference server sends it while a hand is in play. */
  readonly takeBack?: TakeBackStatus;
  /** Chairs may still be changed (wire v14); see `SeatingStatus`. */
  readonly seating?: SeatingStatus;
}

/**
 * Server pushes a new state to a client (projected for their seat). Also
 * re-pushed, with an unchanged `stateVersion`, when only `presence` changed
 * (a seat's transport attached or dropped, a stand-in bot took over or stood
 * down, a seat was bound before the deal).
 */
export interface ServerState {
  readonly kind: 'state';
  readonly stateVersion: number;
  readonly match: MatchView;
  readonly view: AnyView | null;
  /** See `ServerWelcome.presence`. */
  readonly presence?: SeatTuple<SeatPresence>;
  /** See `ServerWelcome.seatNames`; re-pushed like `presence` when a name changes. */
  readonly seatNames?: SeatNames;
  /** See `ServerWelcome.takeBack`; re-pushed when a request opens, is answered or closes. */
  readonly takeBack?: TakeBackStatus;
  /** See `ServerWelcome.seating`. */
  readonly seating?: SeatingStatus;
}

/** Server rejects a client move or session-level action. */
export interface ServerError {
  readonly kind: 'error';
  readonly code: WireErrorCode;
  readonly message: string;
  /** Which client `seq` failed (if applicable). */
  readonly seq?: number;
}

export type WireErrorCode =
  | 'wire-version-mismatch'
  | 'not-your-turn'
  | 'illegal-move'
  | 'stale-state'
  | 'out-of-order-seq'
  | 'unknown-player'
  | 'match-not-started'
  | 'match-over'
  | 'rejoin-failed'
  | 'spectate-failed'
  /** The four seats are already assigned — no room for another seated player. */
  | 'table-full'
  /** The playerId is already bound in an incompatible role (e.g. seated ↔ spectating). */
  | 'role-conflict'
  /** A take-back request or answer that does not apply now (wire v8). */
  | 'take-back-unavailable'
  /** `sit` or `start` after the first deal, or at a server without seating (wire v14). */
  | 'seating-closed'
  /** `start` at a table with open chairs that the host does not fill (wire v14). */
  | 'table-not-full';

/** Heartbeat reply. */
export interface ServerPong {
  readonly kind: 'pong';
  readonly clientTimestamp: number;
  readonly serverTimestamp: number;
}

/** How a match ended: played to its target, or ended early by a player. */
export type MatchEndReason = 'complete' | 'abandoned';

/** Match concluded. */
export interface ServerMatchOver {
  readonly kind: 'matchOver';
  /** Empty for an abandoned match. */
  readonly winners: readonly SeatIndex[];
  readonly finalScores: SeatTuple<number>;
  readonly reason: MatchEndReason;
  /** The seat whose player abandoned the match (`reason: 'abandoned'` only). */
  readonly abandonedBy?: SeatIndex;
}

export type ServerMessage =
  | ServerWelcome
  | ServerState
  | ServerError
  | ServerPong
  | ServerMatchOver;

// Re-export commonly-needed engine types.
export type { Card, Move, SeatIndex, SeatTuple };
