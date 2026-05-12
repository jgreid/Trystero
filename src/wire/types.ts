// Wire format for Stage 3 (server-authoritative multiplayer).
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
  Bid,
  BidsState,
  BreakStatus,
  Card,
  CompletedTrick,
  HandScoreResult,
  Move,
  PassDirection,
  SeatIndex,
  SeatTuple,
  Trump,
} from '../core/types.js';

/** Current wire-format version. Bump on incompatible changes. */
export const WIRE_VERSION = 1 as const;
export type WireVersion = typeof WIRE_VERSION;

/** Stable identifier for a connected player. Server-assigned at join. */
export type PlayerId = string;

// ─── Projected phase (PlayerView-specific) ──────────────────────────────────
//
// Diverges from engine HandPhase in one place: during `passing`, the contents
// of other seats' selections are masked. Own seat sees its own selection;
// others see only a "committed/awaiting" marker.

export type PassSelectionView =
  | { readonly state: 'awaiting' }
  | { readonly state: 'committed' }
  | { readonly state: 'visible'; readonly cards: readonly Card[] };

export type ProjectedPhase =
  | {
      readonly kind: 'bidding';
      readonly bidder: SeatIndex;
      readonly bids: BidsState;
      readonly hookForbidden: Bid | null;
    }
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

// ─── PlayerView ─────────────────────────────────────────────────────────────

export interface PlayerView {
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
  readonly phase: ProjectedPhase;
}

// ─── Match-level view ───────────────────────────────────────────────────────

export interface MatchView {
  readonly defId: string;
  readonly targetScore: number;
  readonly cumulativeScores: SeatTuple<number>;
  readonly handNumber: number;
  readonly dealer: SeatIndex;
  readonly winners: readonly SeatIndex[] | null;
}

// ─── Client → Server messages ───────────────────────────────────────────────

/** Client joins a match. Server responds with `welcome` (seat assignment). */
export interface ClientJoin {
  readonly kind: 'join';
  readonly wireVersion: WireVersion;
  readonly playerId: PlayerId;
  readonly displayName?: string;
}

/** Client signals it's leaving. */
export interface ClientLeave {
  readonly kind: 'leave';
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

/** Heartbeat. Server should `pong` back. */
export interface ClientPing {
  readonly kind: 'ping';
  readonly playerId: PlayerId;
  readonly timestamp: number;
}

export type ClientMessage = ClientJoin | ClientLeave | ClientMove | ClientPing;

// ─── Server → Client messages ───────────────────────────────────────────────

/** Server's response to `join`. Assigns seat + sends initial state. */
export interface ServerWelcome {
  readonly kind: 'welcome';
  readonly wireVersion: WireVersion;
  readonly seat: SeatIndex;
  readonly playerId: PlayerId;
  readonly stateVersion: number;
  readonly match: MatchView;
  readonly hand: PlayerView | null;
}

/** Server pushes a new state to a client (projected for their seat). */
export interface ServerState {
  readonly kind: 'state';
  readonly stateVersion: number;
  readonly match: MatchView;
  readonly hand: PlayerView | null;
}

/** Server rejects a client move. */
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
  | 'match-over';

/** Heartbeat reply. */
export interface ServerPong {
  readonly kind: 'pong';
  readonly clientTimestamp: number;
  readonly serverTimestamp: number;
}

/** Match concluded. */
export interface ServerMatchOver {
  readonly kind: 'matchOver';
  readonly winners: readonly SeatIndex[];
  readonly finalScores: SeatTuple<number>;
}

export type ServerMessage =
  | ServerWelcome
  | ServerState
  | ServerError
  | ServerPong
  | ServerMatchOver;

// Re-export commonly-needed engine types.
export type { Card, Move, SeatIndex, SeatTuple };
