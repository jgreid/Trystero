// In-process reference server.
//
// Encapsulates the server-authoritative reducer pattern documented in
// STAGE3_PROTOCOL.md: clients send `ClientMessage`, the server applies via
// `validateMove` + `applyMove`, broadcasts projected state via callbacks.
// No transport — clients are objects with synchronous callbacks. A real
// Workers / WebSocket implementation swaps the I/O while keeping the
// reducer identical.
//
// Wire v2 surfaces:
//   - `rejoin`: a player whose seat is still bound but whose sink was
//     removed (transport drop) gets a fresh `welcome` with `resumed: true`
//     and the current projected state.
//   - `spectate`: a non-seated subscriber that receives `state` pushes with
//     a SpectatorView (no hand, masked passing). Spectators don't consume
//     seats and don't gate match start.
//
// Wire v3 surfaces:
//   - `leave` mid-match keeps the seat bound (the other three are mid-hand)
//     and tells `onSeatLeft` listeners — the host's seat steward hands the
//     seat to a stand-in at once. Before the deal or after the match it frees
//     the seat as before.
//   - `abandon`: any seated player concludes the match with no winners;
//     `matchOver` carries `reason: 'abandoned'` and `abandonedBy`.
//
// Seat names (R23): every `welcome` / `state` also carries `seatNames`, the
// sanitized display name each seated player gave on `join` / `rejoin` (null
// for an unnamed human, a bot, an empty seat); a rename is pushed like a
// presence change, and the names ride in the snapshot.
//
// Presence: every `welcome` / `state` carries a per-seat `presence` tuple
// (connected / away / bot / empty — see wire/types.ts), and a change that
// only affects presence (a seated player's sink attached or dropped, a bot
// marked or unmarked, a seat bound before the deal) re-pushes `state` with an
// unchanged `stateVersion`. Which ids are bot-driven is transport knowledge
// (bot fill, a stand-in steward) told to the server via `markBot`; it is not
// persisted — a host that restores a room re-marks its bots as it re-seats
// them.

import type {
  GameDef,
  HandState,
  MatchState,
  PRNG,
  SeatIndex,
  SeatTuple,
} from '../core/types.js';
import { chairCount, fillSeats, mapSeats, playingSeats } from '../core/types.js';
import { dealHand, finalizeHand, makeMatch } from '../core/engine.js';
import { tacticianBot } from '../bots/tactician.js';
// Server bots decide synchronously (the other table is played at deal time):
// every game's bot kit is installed up front, not loaded on demand.
import '../bots/allBotKits.js';
import { withOtherTable } from '../sim/runner.js';
import { isSeedablePrng, mulberry32 } from '../modules/prng.js';
import {
  TAKE_BACKS_PER_HAND,
  TAKE_BACK_ANSWER_MS,
  WIRE_VERSION,
  projectForSpectator,
  projectHandFor,
  projectMatch,
  validateMove,
} from '../wire/index.js';
import { sanitizeDisplayName } from '../wire/displayName.js';
import { toldMover } from '../wire/view.js';
import type {
  ClientAbandon,
  ClientJoin,
  ClientLeave,
  ClientMessage,
  ClientMove,
  ClientTakeBackAnswer,
  ClientTakeBackRequest,
  ClientPing,
  ClientRejoin,
  ClientSit,
  ClientSpectate,
  ClientStart,
  SeatingStatus,
  PlayerId,
  SeatNames,
  SeatPresence,
  ServerMatchOver,
  TakeBackStatus,
  ServerMessage,
} from '../wire/types.js';

export type ServerSink = (msg: ServerMessage) => void;

export interface ServerOptions {
  readonly def: GameDef;
  readonly rng: PRNG;
  readonly targetScore?: number;
  /**
   * The house rules the table plays (ids of `def.houseRules`; the rest stand
   * as the game ships them). They are fixed when the match is made and ride in
   * the snapshot, so a restore needs none.
   */
  readonly houseRules?: Readonly<Record<string, boolean>>;
  /** If provided, called for every message — useful for the demo's tracing. */
  readonly onTrace?: (event: TraceEvent) => void;
  /**
   * Per-hand summary pause. When > 0, a hand-ending move first broadcasts the
   * `scoring` state and holds it for this many ms before the next hand is dealt
   * and broadcast — the beat a table needs to read the hand's result (the
   * local UI's HandSummaryModal). When 0 or absent (the default), scoring →
   * next deal collapses into the one move, synchronously, as before: the
   * behaviour every in-process caller (tests, demos, bot harnesses) relies on.
   * A concluded match never pauses: its final `scoring` state stays up.
   */
  readonly handSummaryMs?: number;
  /**
   * Called after every committed change to the persisted state — a seat
   * bound or freed, a move applied, the deferred deal committed. A host that
   * persists the room (the Worker's Durable Object) takes `snapshot()` here.
   * Never called for transport-only changes (sinks, spectators) or pings.
   */
  readonly onCommit?: () => void;
  /**
   * A sink threw while being handed a message. Every transport guards its
   * own send, so a throw here is a client object's bug (a bot deciding
   * inside its sink). The server reports it and carries on: a broadcast
   * still reaches every other sink, and the commit that caused it is
   * already made. Absent this hook the first such error is rethrown once
   * the broadcast is complete, so a bug is never swallowed in tests.
   */
  readonly onSinkError?: (err: unknown, playerId: PlayerId) => void;
  /**
   * Let players choose their chairs (wire v14). Before the first deal a
   * seated player may `sit` elsewhere, and a table that two or more people
   * share is not dealt the moment it fills: it waits for one of them to
   * `start`, so the last to arrive can still change chairs. A table with one
   * person (the rest bots) is dealt at once, as without the option. Absent:
   * `sit` and `start` are refused and a full table is dealt at once.
   */
  readonly seating?: boolean;
  /**
   * A player asked to `start` a table that still has `free` open chairs. A
   * host that can seat bots (the Worker's room) does it here, synchronously;
   * the table is dealt as soon as it is full. Absent: such a `start` is
   * answered `table-not-full`. Only consulted with `seating`.
   */
  readonly onStartRequested?: (free: number) => void;
}

/**
 * Everything that constitutes a match's identity, as plain JSON-safe data:
 * the state a host must persist so a restarted process can `restore` the
 * room and every player can `rejoin` it. Sinks and spectators are transport
 * state and are NOT included — clients re-attach.
 */
export interface ServerSnapshot {
  readonly version: 1;
  readonly match: MatchState;
  readonly hand: HandState | null;
  readonly stateVersion: number;
  readonly seatBindings: readonly (readonly [SeatIndex, PlayerId])[];
  readonly lastSeqByPlayer: readonly (readonly [PlayerId, number])[];
  /** Display names per player (R23); absent in snapshots written before it existed. */
  readonly displayNames?: readonly (readonly [PlayerId, string])[];
  /**
   * The deal stream's state word (see `SeedablePRNG`), so a restored room
   * deals the cards this one would have — never re-dealing cards players
   * have already seen. `null` when the configured PRNG can't be captured;
   * `restore` then uses the PRNG it is given.
   */
  readonly rng: number | null;
  /**
   * A hand-summary hold in progress: the already-finalized match and dealt
   * hand waiting on the timer. `restore` re-arms the pause.
   */
  readonly pendingAdvance: { readonly match: MatchState; readonly hand: HandState } | null;
  /**
   * The seat whose player abandoned the match (wire v3), when it was. Absent
   * otherwise, so older snapshots read the same.
   */
  readonly abandonedBy?: SeatIndex;
  /**
   * Take-backs (wire v8): the hand before each recent human move this hand,
   * and the asks each seat has used. Absent in older snapshots (none to take
   * back). A request in progress is not kept: a restart drops it.
   */
  readonly takeBacks?: {
    readonly handNumber: number;
    readonly ring: readonly TakeBackEntry[];
    readonly used: SeatTuple<number>;
  };
}

/** One human move this hand: the hand before it, and the seat whose player made it. */
export interface TakeBackEntry {
  readonly before: HandState;
  readonly seat: SeatIndex;
  readonly stateVersion: number;
}

/** Recent human moves kept for take-backs: enough for every seat's last few. */
const TAKE_BACK_RING = 2 * TAKE_BACKS_PER_HAND;

export type TraceEvent =
  | { readonly direction: 'in'; readonly msg: ClientMessage }
  | { readonly direction: 'out'; readonly playerId: PlayerId; readonly msg: ServerMessage };

export class InProcessServer {
  private match: MatchState;
  private hand: HandState | null = null;
  private stateVersion = 0;

  private readonly sinks = new Map<PlayerId, ServerSink>();
  /** Seat-bound players. Survives transport drops; cleared only by `leave`. */
  private readonly seatBindings = new Map<SeatIndex, PlayerId>();
  /** Read-only subscribers. Set, not seat-keyed — any number allowed. */
  private readonly spectators = new Set<PlayerId>();
  private readonly lastSeqByPlayer = new Map<PlayerId, number>();
  /** Sanitized display names, kept per player for as long as their seat binding (R23). */
  private readonly displayNames = new Map<PlayerId, string>();
  /**
   * Ids driven by a server-side bot (a fill bot, or a stand-in for an away
   * player). Transport knowledge, told to the server with `markBot`; feeds
   * `presence()` only.
   */
  private readonly botDriven = new Set<PlayerId>();
  /** A seated player sent `start` (see `ServerOptions.seating`). Transport-level: a restart asks again. */
  private startRequested = false;
  /** Set when a seated player abandoned the match (see `handleAbandon`). */
  private abandonedBy: SeatIndex | null = null;
  /** Hosts' hooks for a mid-match `leave` (the seat steward). */
  private readonly seatLeftListeners = new Set<(playerId: PlayerId, seat: SeatIndex) => void>();
  /** Hosts' hooks for a change in who is at the table (see `onAudienceChange`). */
  private readonly audienceListeners = new Set<() => void>();
  /** Sink errors collected during a broadcast, rethrown once it is complete. */
  private sinkErrors: { readonly err: unknown; readonly playerId: PlayerId }[] | null = null;
  /**
   * The next hand, already finalized + dealt, waiting out the hand-summary
   * pause. Computed eagerly at the hand-ending move so the timer can't throw
   * (dealHand/finalizeHand have already run) and the RNG is consumed in the
   * same order as the synchronous path.
   */
  /**
   * Take-backs (wire v8). `ring`: the hand before each recent human move this
   * hand, oldest first; `used`: asks granted per seat this hand. Both belong
   * to hand `takeBackHand` and are dropped lazily once the hand number moves.
   */
  private takeBackHand = -1;
  private takeBackRing: TakeBackEntry[] = [];
  private takeBackUsed: [number, number, number, number] = [0, 0, 0, 0];
  /** A request waiting on the other humans' answers. Transport-level: not persisted. */
  private takeBackPending: {
    readonly from: SeatIndex;
    readonly target: TakeBackEntry;
    readonly awaiting: Set<SeatIndex>;
    readonly deadline: number;
    timer: ReturnType<typeof setTimeout> | null;
  } | null = null;

  private pendingAdvance: {
    /** null once `dispose()` has cancelled the timer; the data stays. */
    timer: ReturnType<typeof setTimeout> | null;
    readonly match: MatchState;
    readonly hand: HandState;
  } | null = null;

  constructor(private readonly opts: ServerOptions) {
    this.match = makeMatch(opts.def, {
      ...(opts.targetScore !== undefined ? { targetScore: opts.targetScore } : {}),
      ...(opts.houseRules !== undefined ? { houseRules: opts.houseRules } : {}),
    });
    this.takeBackUsed = this.chairs().map(() => 0) as [number, number, number, number];
  }

  /**
   * Rebuild a server from a `snapshot()`. `opts.def` must be the same game;
   * `opts.rng` is used only when the snapshot carries no PRNG state. Seat
   * bindings and seq cursors come back exactly, so bound players `rejoin`
   * (a `join` from a bound id routes to rejoin) and a hold in progress is
   * re-armed for the full `handSummaryMs`.
   */
  static restore(opts: ServerOptions, snap: ServerSnapshot): InProcessServer {
    if (snap.version !== 1) {
      throw new Error(`InProcessServer.restore: unsupported snapshot version ${String(snap.version)}`);
    }
    if (snap.match.defId !== opts.def.id) {
      throw new Error(
        `InProcessServer.restore: snapshot is for ${snap.match.defId}, server is ${opts.def.id}`,
      );
    }
    const rng = snap.rng !== null ? mulberry32(snap.rng) : opts.rng;
    const server = new InProcessServer({ ...opts, rng });
    server.match = snap.match;
    server.hand = snap.hand;
    server.stateVersion = snap.stateVersion;
    for (const [seat, pid] of snap.seatBindings) server.seatBindings.set(seat, pid);
    for (const [pid, seq] of snap.lastSeqByPlayer) server.lastSeqByPlayer.set(pid, seq);
    for (const [pid, name] of snap.displayNames ?? []) server.displayNames.set(pid, name);
    if (snap.abandonedBy !== undefined) server.abandonedBy = snap.abandonedBy;
    if (snap.takeBacks !== undefined) {
      server.takeBackHand = snap.takeBacks.handNumber;
      server.takeBackRing = [...snap.takeBacks.ring];
      server.takeBackUsed = [...snap.takeBacks.used] as [number, number, number, number];
    }
    if (snap.pendingAdvance !== null) {
      server.scheduleAdvance(snap.pendingAdvance.match, snap.pendingAdvance.hand);
    } else if (snap.hand?.phase.kind === 'scoring' && snap.match.winners === null) {
      // A mid-match scoring hand with no deferred deal can never advance: no
      // move is legal in `scoring`, and the RNG has already produced the
      // next deal this snapshot lost. Refuse rather than restore a wedge.
      throw new Error(
        'InProcessServer.restore: snapshot holds a mid-match scoring hand with no pending deal',
      );
    }
    return server;
  }

  /** Plain-data capture of the match for persistence (see `ServerSnapshot`). */
  snapshot(): ServerSnapshot {
    return {
      version: 1,
      match: this.match,
      hand: this.hand,
      stateVersion: this.stateVersion,
      seatBindings: [...this.seatBindings.entries()],
      lastSeqByPlayer: [...this.lastSeqByPlayer.entries()],
      displayNames: [...this.displayNames.entries()],
      rng: isSeedablePrng(this.opts.rng) ? this.opts.rng.state() : null,
      pendingAdvance:
        this.pendingAdvance !== null
          ? { match: this.pendingAdvance.match, hand: this.pendingAdvance.hand }
          : null,
      ...(this.abandonedBy !== null ? { abandonedBy: this.abandonedBy } : {}),
      ...(this.takeBackRing.length > 0 || this.takeBackUsed.some((n) => n > 0)
        ? { takeBacks: { handNumber: this.takeBackHand, ring: [...this.takeBackRing], used: [...this.takeBackUsed] as SeatTuple<number> } }
        : {}),
    };
  }

  /**
   * Subscribe to mid-match `leave`s: the seat stays bound and away, and the
   * listener (the host's seat steward) decides who plays it. Returns an
   * unsubscribe function.
   */
  onSeatLeft(listener: (playerId: PlayerId, seat: SeatIndex) => void): () => void {
    this.seatLeftListeners.add(listener);
    return () => {
      this.seatLeftListeners.delete(listener);
    };
  }

  /**
   * Called after anything that changes who is at the table: a sink attached
   * or dropped, a spectator subscribed or gone, a seat marked bot-driven or
   * handed back. The steward's "nobody is watching" policy re-checks on it.
   * Listeners run after the change is applied and any presence push sent;
   * they must not drive the reducer synchronously (use a timer).
   */
  onAudienceChange(listener: () => void): () => void {
    this.audienceListeners.add(listener);
    return () => {
      this.audienceListeners.delete(listener);
    };
  }

  /**
   * Whether anyone other than `playerId` is at the table right now: a seated
   * human with a sink attached (bot-driven seats do not count), or a
   * subscribed spectator. The steward's takeover policy: a seat is only
   * handed to a stand-in while someone is there to play against it.
   */
  othersAtTable(playerId: PlayerId): boolean {
    if (this.spectators.size > 0) return true;
    for (const pid of this.seatBindings.values()) {
      if (pid !== playerId && this.sinks.has(pid) && !this.botDriven.has(pid)) return true;
    }
    return false;
  }

  /**
   * Subscribe a client (seated player OR spectator). Must precede any
   * further messages from the client. For a reconnect, the same playerId
   * that was previously bound to a seat can `connect` again with a fresh
   * sink, then send `rejoin` to receive current state.
   */
  connect(playerId: PlayerId, sink: ServerSink): void {
    this.sinks.set(playerId, sink);
    // A seated player's transport (re)attaching is a presence change the
    // table should see. Their own handshake reply carries the same presence,
    // so their fresh sink is skipped — nothing reaches a client before its
    // welcome. A bot-driven id reads `bot` with or without a sink: no change.
    if (this.seatFor(playerId) !== undefined && !this.botDriven.has(playerId)) {
      this.broadcastPresence(playerId);
    }
    this.notifyAudience();
  }

  /**
   * Drop the sink for `playerId` (transport drop). The seat binding (if
   * any) and the spectator subscription are preserved so a `rejoin` can
   * resume cleanly. Use `handle({ kind: 'leave', ... })` for a clean exit
   * that frees the seat.
   */
  disconnect(playerId: PlayerId): void {
    this.sinks.delete(playerId);
    // A non-seated subscriber (a spectator, or a connection that never took a
    // seat) has no resumable state, and a dropped socket can't send `leave`.
    // Reclaim its spectator subscription and seq cursor here so they don't
    // leak: otherwise `spectators` grows unbounded across spectator churn and
    // every `broadcastState` wastes work iterating dead ids. Seated players
    // keep both so an in-session `rejoin` resumes cleanly.
    if (this.seatFor(playerId) === undefined) {
      this.spectators.delete(playerId);
      this.lastSeqByPlayer.delete(playerId);
      this.notifyAudience();
      return;
    }
    // A seated player went away: tell the table (the dropped sink is gone).
    this.broadcastPresence();
    this.notifyAudience();
  }

  /** Drive the reducer with one incoming message. */
  handle(msg: ClientMessage): void {
    this.opts.onTrace?.({ direction: 'in', msg });
    switch (msg.kind) {
      case 'join':
        this.handleJoin(msg);
        return;
      case 'rejoin':
        this.handleRejoin(msg);
        return;
      case 'spectate':
        this.handleSpectate(msg);
        return;
      case 'leave':
        this.handleLeave(msg);
        return;
      case 'abandon':
        this.handleAbandon(msg);
        return;
      case 'move':
        this.handleMove(msg);
        return;
      case 'takeBackRequest':
        this.handleTakeBackRequest(msg);
        return;
      case 'takeBackAnswer':
        this.handleTakeBackAnswer(msg);
        return;
      case 'sit':
        this.handleSit(msg);
        return;
      case 'start':
        this.handleStart(msg);
        return;
      case 'ping':
        this.handlePing(msg);
        return;
    }
  }

  /** Whether the match has assigned every seat (three at a three-player table). */
  isReady(): boolean {
    return this.seatBindings.size === this.tableSize();
  }

  /** Seats at the table: four, or three for a three-player game (seat 3 stays empty). */
  tableSize(): number {
    return playingSeats(this.opts.def).length;
  }

  /** Number of seats currently bound to players (0–4). */
  seatedCount(): number {
    return this.seatBindings.size;
  }

  /** Whether the match has concluded (played out or abandoned). */
  isOver(): boolean {
    return this.match.winners !== null;
  }

  /** Whether a player ended the match early with `abandon`. */
  isAbandoned(): boolean {
    return this.abandonedBy !== null;
  }

  /** Read-only access to current match state (for demos / inspection). */
  getMatch(): MatchState {
    return this.match;
  }

  /** Read-only count of active spectator subscriptions. */
  spectatorCount(): number {
    return this.spectators.size;
  }

  /** The seat `playerId` is bound to, or undefined (spectators, strangers). */
  seatOf(playerId: PlayerId): SeatIndex | undefined {
    return this.seatFor(playerId);
  }

  /** Every bound seat with its player id (a copy). */
  seatedPlayers(): readonly (readonly [SeatIndex, PlayerId])[] {
    return [...this.seatBindings.entries()];
  }

  /** Whether a transport sink is currently attached for `playerId`. */
  isConnected(playerId: PlayerId): boolean {
    return this.sinks.has(playerId);
  }

  /**
   * Record that `playerId` is driven by a server-side bot (a fill bot before
   * it joins, or a stand-in taking over an away player's seat). Idempotent.
   * A seated id's change is pushed to the table as presence.
   */
  markBot(playerId: PlayerId): void {
    if (this.botDriven.has(playerId)) return;
    this.botDriven.add(playerId);
    if (this.seatFor(playerId) !== undefined) this.broadcastPresence();
    this.notifyAudience();
  }

  /** The human is back behind `playerId` (a stand-in stood down). Idempotent. */
  unmarkBot(playerId: PlayerId): void {
    if (!this.botDriven.delete(playerId)) return;
    if (this.seatFor(playerId) !== undefined) this.broadcastPresence();
    this.notifyAudience();
  }

  isBotDriven(playerId: PlayerId): boolean {
    return this.botDriven.has(playerId);
  }

  /**
   * A stand-in bot leaves `playerId`'s seat: drop its sink and its bot mark
   * in one step, so the table sees a single push (`away` if the seat is
   * still bound) instead of a misleading `connected` in between. The human's
   * own `connect` then pushes `connected`.
   */
  detachBot(playerId: PlayerId): void {
    const hadSink = this.sinks.delete(playerId);
    const wasBot = this.botDriven.delete(playerId);
    if ((hadSink || wasBot) && this.seatFor(playerId) !== undefined) this.broadcastPresence();
    if (hadSink || wasBot) this.notifyAudience();
  }

  /** Per-seat presence right now (public; see `SeatPresence`). */
  presence(): SeatTuple<SeatPresence> {
    return mapSeats(this.chairs(), (_, seat): SeatPresence => {
      const pid = this.seatBindings.get(seat);
      if (pid === undefined) return 'empty';
      if (this.botDriven.has(pid)) return 'bot';
      return this.sinks.has(pid) ? 'connected' : 'away';
    });
  }

  /** Per-seat display names right now (public; see `SeatNames`). */
  seatNames(): SeatNames {
    return mapSeats(this.chairs(), (_, seat): string | null => {
      const pid = this.seatBindings.get(seat);
      return pid === undefined ? null : (this.displayNames.get(pid) ?? null);
    });
  }

  /** Store a sanitized name for `playerId`; true when it changed. Nothing (or an empty name) keeps the current one. */
  private setDisplayName(playerId: PlayerId, raw: string | undefined): boolean {
    const name = sanitizeDisplayName(raw);
    if (name === undefined || this.displayNames.get(playerId) === name) return false;
    this.displayNames.set(playerId, name);
    return true;
  }

  /** True while a scored hand is held before the next deal (also after `dispose()`, until restored). */
  isHoldingHandSummary(): boolean {
    return this.pendingAdvance !== null;
  }

  /**
   * Cancel a pending hand-summary timer. Call when the hosting transport
   * shuts the room down (idle eviction, process exit) so a timer can't fire
   * into dead sinks. The deferred deal itself is kept, so `snapshot()` after
   * `dispose()` still carries it and a `restore` re-arms it; a disposed
   * server is otherwise not meant to be reused.
   */
  dispose(): void {
    if (this.pendingAdvance?.timer != null) {
      clearTimeout(this.pendingAdvance.timer);
      this.pendingAdvance.timer = null;
    }
    if (this.takeBackPending?.timer != null) {
      clearTimeout(this.takeBackPending.timer);
      this.takeBackPending.timer = null;
    }
  }

  // ─── Message handlers ──────────────────────────────────────────────────

  private handleJoin(msg: ClientJoin): void {
    if (msg.wireVersion !== WIRE_VERSION) {
      this.sendTo(msg.playerId, {
        kind: 'error',
        code: 'wire-version-mismatch',
        message: `expected wireVersion=${WIRE_VERSION}, got ${msg.wireVersion}`,
      });
      return;
    }
    if (this.seatFor(msg.playerId) !== undefined) {
      // Same playerId already seated. This is the "I forgot I was joined"
      // case; route to rejoin semantics so the client gets fresh state.
      this.handleRejoin({
        kind: 'rejoin',
        wireVersion: msg.wireVersion,
        playerId: msg.playerId,
        lastStateVersion: 0,
        ...(msg.displayName !== undefined ? { displayName: msg.displayName } : {}),
      });
      return;
    }
    if (this.spectators.has(msg.playerId)) {
      // Symmetric to handleSpectate's seat-collision check: a playerId
      // can be seated OR a spectator, never both. A client that wants to
      // upgrade from spectator → seated should `leave` first, then `join`.
      this.sendTo(msg.playerId, {
        kind: 'error',
        code: 'role-conflict',
        message: `playerId ${msg.playerId} is already spectating; cannot join as a seated player`,
      });
      return;
    }
    if (this.seatBindings.size >= this.tableSize()) {
      this.sendTo(msg.playerId, {
        kind: 'error',
        code: 'table-full',
        message: 'all seats filled',
      });
      return;
    }
    // Assign the next free seat.
    let seat: SeatIndex | undefined;
    for (const s of playingSeats(this.opts.def)) {
      if (!this.seatBindings.has(s)) {
        seat = s;
        break;
      }
    }
    if (seat === undefined) {
      this.sendTo(msg.playerId, { kind: 'error', code: 'table-full', message: 'no seat' });
      return;
    }
    this.seatBindings.set(seat, msg.playerId);
    this.setDisplayName(msg.playerId, msg.displayName);

    // If we're now full, deal hand 1 (unless the table waits for `start`).
    if (this.readyToDeal()) {
      this.hand = this.deal(this.match);
      this.stateVersion++;
    }
    this.opts.onCommit?.();

    this.sendTo(msg.playerId, {
      kind: 'welcome',
      wireVersion: WIRE_VERSION,
      seat,
      playerId: msg.playerId,
      stateVersion: this.stateVersion,
      resumed: false,
      match: projectMatch(this.match),
      view: this.hand ? projectHandFor(this.hand, seat) : null,
      presence: this.presence(),
      seatNames: this.seatNames(),
      ...this.takeBackField(),
      ...this.seatingField(),
    });

    if (this.seatBindings.size === this.tableSize() && this.hand) {
      // Once full, push initial state to all four — they need it to act.
      this.broadcastState();
    } else {
      // Not yet dealt: the others learn a seat filled ("2 of 4 seated"). The
      // joiner's welcome already carries it.
      this.broadcastPresence(msg.playerId);
    }

    // A seat can be free post-conclusion (a `leave` after the match ends), so
    // a fresh join can land in a concluded match. Replay the matchOver just
    // like rejoin/spectate do — otherwise the newcomer gets a welcome and then
    // silence: no move is ever accepted (`match-over`) and clients that key
    // "done" off this message (WsClient.done$, LocalClient.isDone) hang.
    if (this.match.winners !== null) {
      this.sendTo(msg.playerId, this.matchOverMessage(this.match.winners));
    }
  }

  private handleRejoin(msg: ClientRejoin): void {
    if (msg.wireVersion !== WIRE_VERSION) {
      this.sendTo(msg.playerId, {
        kind: 'error',
        code: 'wire-version-mismatch',
        message: `expected wireVersion=${WIRE_VERSION}, got ${msg.wireVersion}`,
      });
      return;
    }
    const seat = this.seatFor(msg.playerId);
    if (seat === undefined) {
      this.sendTo(msg.playerId, {
        kind: 'error',
        code: 'rejoin-failed',
        message: `playerId ${msg.playerId} is not bound to a seat (call \`join\` first)`,
      });
      return;
    }
    // Reset the per-player seq cursor on rejoin. The cursor is preserved across a
    // transport `disconnect` so an in-session reconnect stays monotonic — but a
    // client that remounts fresh (a browser page RELOAD, which keeps the same
    // sessionStorage playerId and so rejoins the SAME seat) restarts its counter
    // at 0. With the old cursor still at N, that client's first N+1 moves were
    // rejected as `out-of-order-seq` and the board looked frozen after F5. The
    // seq cursor is only a per-connection ordering guard; duplicate/stale moves
    // are independently rejected by the `basedOnStateVersion` optimistic-
    // concurrency check, so clearing it on rejoin is safe for both the Node
    // WsClient (its seq keeps climbing, still > -1) and the browser (restarts at
    // 0 > -1). This path also covers handleJoin's join→rejoin routing.
    const seqCleared = this.lastSeqByPlayer.delete(msg.playerId);
    // A new name on the way back in (or a `join` from a bound id carrying
    // one): kept, persisted, and pushed to the table once this welcome is out.
    const renamed = this.setDisplayName(msg.playerId, msg.displayName);
    if (seqCleared || renamed) this.opts.onCommit?.();
    this.sendTo(msg.playerId, {
      kind: 'welcome',
      wireVersion: WIRE_VERSION,
      seat,
      playerId: msg.playerId,
      stateVersion: this.stateVersion,
      resumed: true,
      match: projectMatch(this.match),
      view: this.hand ? projectHandFor(this.hand, seat) : null,
      presence: this.presence(),
      seatNames: this.seatNames(),
      ...this.takeBackField(),
      ...this.seatingField(),
    });
    if (renamed) this.broadcastPresence(msg.playerId);
    // If the match has already concluded, replay the matchOver so a fresh
    // reconnect can render the terminal screen rather than hanging.
    if (this.match.winners !== null) {
      this.sendTo(msg.playerId, this.matchOverMessage(this.match.winners));
    }
  }

  /**
   * Re-subscribe a spectator without a handshake: a host that rebuilt this
   * server from a snapshot (a Durable Object waking from hibernation) knows
   * which of its still-open sockets were watching, and they already hold a
   * welcome. Subscriptions are transport state and are not in the snapshot.
   * No-op for a seated id.
   */
  resubscribe(playerId: PlayerId): void {
    if (this.seatFor(playerId) !== undefined) return;
    this.spectators.add(playerId);
    this.notifyAudience();
  }

  private handleSpectate(msg: ClientSpectate): void {
    if (msg.wireVersion !== WIRE_VERSION) {
      this.sendTo(msg.playerId, {
        kind: 'error',
        code: 'wire-version-mismatch',
        message: `expected wireVersion=${WIRE_VERSION}, got ${msg.wireVersion}`,
      });
      return;
    }
    // A spectator's playerId must not collide with a seated player. If it
    // does, refuse — the same id can't be both.
    if (this.seatFor(msg.playerId) !== undefined) {
      this.sendTo(msg.playerId, {
        kind: 'error',
        code: 'spectate-failed',
        message: `playerId ${msg.playerId} is already seated; spectate with a different id`,
      });
      return;
    }
    this.spectators.add(msg.playerId);
    this.notifyAudience();
    this.sendTo(msg.playerId, {
      kind: 'welcome',
      wireVersion: WIRE_VERSION,
      seat: null,
      playerId: msg.playerId,
      stateVersion: this.stateVersion,
      resumed: false,
      match: projectMatch(this.match),
      view: this.hand ? projectForSpectator(this.hand) : null,
      presence: this.presence(),
      seatNames: this.seatNames(),
      ...this.takeBackField(),
      ...this.seatingField(),
    });
    // If the match has already concluded, replay the matchOver so a
    // spectator that joins post-game sees the result.
    if (this.match.winners !== null) {
      this.sendTo(msg.playerId, this.matchOverMessage(this.match.winners));
    }
  }

  private handleLeave(msg: ClientLeave): void {
    const seat = this.seatFor(msg.playerId);
    // Mid-match (dealt, not concluded) a seated player's `leave` keeps the
    // seat: freeing it would stall the other three until a stranger joined.
    // The binding stays, the sink goes (the seat reads `away`), and the
    // host's seat steward hands it to a stand-in at once; the same id coming
    // back supersedes the stand-in like any reconnect. The seq cursor goes
    // with the sink — a returning client starts counting afresh.
    if (seat !== undefined && this.hand !== null && this.match.winners === null) {
      const hadSink = this.sinks.delete(msg.playerId);
      if (this.lastSeqByPlayer.delete(msg.playerId)) this.opts.onCommit?.();
      if (hadSink && !this.botDriven.has(msg.playerId)) this.broadcastPresence();
      if (hadSink) this.notifyAudience();
      for (const listener of [...this.seatLeftListeners]) listener(msg.playerId, seat);
      return;
    }
    // Otherwise — before the first deal, or once the match is over — `leave`
    // frees the seat, so the waiting room (or a finished table) has room for
    // someone else.
    let changed = false;
    for (const [s, pid] of this.seatBindings) {
      if (pid === msg.playerId) {
        this.seatBindings.delete(s);
        changed = true;
      }
    }
    this.spectators.delete(msg.playerId);
    this.sinks.delete(msg.playerId);
    this.botDriven.delete(msg.playerId);
    if (this.displayNames.delete(msg.playerId)) changed = true;
    // `leave` is a clean exit that frees the seat — drop the per-player seq
    // cursor too. Otherwise a later re-`join` under the same playerId (whose
    // fresh client resets seq to 0) would have its first move rejected as
    // `out-of-order-seq` against the stale cursor, and the map would grow
    // unbounded across churned players. (A transport `disconnect` keeps the
    // cursor so an in-session `rejoin` stays monotonic — only `leave` clears.)
    if (this.lastSeqByPlayer.delete(msg.playerId)) changed = true;
    // Only a real change commits: a `leave` from an unseated id (a spectator,
    // a socket that never joined) must not cost the host a snapshot + write.
    if (changed) {
      this.opts.onCommit?.();
      this.broadcastPresence(); // a seat is empty now
    }
    this.notifyAudience();
  }

  /**
   * Any seated player ends the match for everyone (wire v3). The match is
   * concluded with no winners at its current scores; a hand-summary hold in
   * progress is dropped (its deferred deal is never played). The table sees
   * the final `state` and then `matchOver { reason: 'abandoned' }`.
   */
  // ─── Seating (wire v14) ────────────────────────────────────────────────────

  /** Seated ids that no server-side bot drives. */
  private humansSeated(): number {
    let n = 0;
    for (const pid of this.seatBindings.values()) if (!this.botDriven.has(pid)) n++;
    return n;
  }

  /** Chairs may still be changed: `seating` is on and no hand has been dealt. */
  private seatingOpen(): boolean {
    return this.opts.seating === true && this.hand === null && this.match.winners === null;
  }

  /**
   * A full table with no hand yet is dealt now, unless it is one that waits
   * for `start`: `seating` is on, two or more people share it, and none of
   * them has asked.
   */
  private readyToDeal(): boolean {
    if (this.hand !== null || this.seatBindings.size !== this.tableSize()) return false;
    if (this.opts.seating !== true || this.startRequested) return true;
    return this.humansSeated() < 2;
  }

  private seatingField(): { readonly seating?: SeatingStatus } {
    if (!this.seatingOpen()) return {};
    return { seating: { full: this.seatBindings.size === this.tableSize(), fill: this.opts.onStartRequested !== undefined } };
  }

  /** The `welcome` that tells a player whose chair changed where they now sit. */
  private sendSeat(playerId: PlayerId, seat: SeatIndex): void {
    this.sendTo(playerId, {
      kind: 'welcome',
      wireVersion: WIRE_VERSION,
      seat,
      playerId,
      stateVersion: this.stateVersion,
      resumed: true,
      match: projectMatch(this.match),
      view: this.hand ? projectHandFor(this.hand, seat) : null,
      presence: this.presence(),
      seatNames: this.seatNames(),
      ...this.seatingField(),
    });
  }

  private handleSit(msg: ClientSit): void {
    const from = this.seatFor(msg.playerId);
    if (from === undefined) {
      this.sendTo(msg.playerId, { kind: 'error', code: 'unknown-player', message: 'only a seated player can change chairs' });
      return;
    }
    if (!this.seatingOpen()) {
      this.sendTo(msg.playerId, { kind: 'error', code: 'seating-closed', message: 'chairs can be changed only before the first deal' });
      return;
    }
    const to = msg.seat;
    if (!playingSeats(this.opts.def).includes(to)) {
      this.sendTo(msg.playerId, { kind: 'error', code: 'seating-closed', message: `seat ${to} is not in play at this table` });
      return;
    }
    if (to === from) return;
    // An open chair is taken; a held one is swapped, whoever holds it. Before
    // the deal nothing rides on a chair, and anyone moved can move back.
    const other = this.seatBindings.get(to);
    this.seatBindings.set(to, msg.playerId);
    if (other !== undefined) this.seatBindings.set(from, other);
    else this.seatBindings.delete(from);
    this.opts.onCommit?.();
    this.sendSeat(msg.playerId, to);
    if (other !== undefined) this.sendSeat(other, from);
    this.broadcastPresence();
  }

  private handleStart(msg: ClientStart): void {
    if (this.seatFor(msg.playerId) === undefined) {
      this.sendTo(msg.playerId, { kind: 'error', code: 'unknown-player', message: 'only a seated player can deal' });
      return;
    }
    if (!this.seatingOpen()) {
      this.sendTo(msg.playerId, { kind: 'error', code: 'seating-closed', message: 'the first hand has been dealt' });
      return;
    }
    const free = this.tableSize() - this.seatBindings.size;
    if (free > 0 && this.opts.onStartRequested === undefined) {
      this.sendTo(msg.playerId, { kind: 'error', code: 'table-not-full', message: `${free} chair(s) still open` });
      return;
    }
    this.startRequested = true;
    // The host seats its bots through `join`, which deals when the last lands.
    if (free > 0) this.opts.onStartRequested?.(free);
    if (this.readyToDeal()) {
      this.hand = this.deal(this.match);
      this.stateVersion++;
      this.opts.onCommit?.();
      this.broadcastState();
    }
  }

  private handleAbandon(msg: ClientAbandon): void {
    const seat = this.seatFor(msg.playerId);
    if (seat === undefined) {
      this.sendTo(msg.playerId, {
        kind: 'error',
        code: 'not-your-turn',
        message: `only a seated player can abandon the match`,
      });
      return;
    }
    if (this.match.winners !== null) {
      this.sendTo(msg.playerId, { kind: 'error', code: 'match-over', message: 'match is concluded' });
      return;
    }
    // A hand-summary hold in progress: the hand on the felt is scored and its
    // totals sit in the deferred match, so the final scores come from there —
    // exactly what a match that ends on its target reports — while the hand
    // stays the scoring hand and the deferred deal is never played.
    let finalMatch = this.match;
    if (this.pendingAdvance !== null) {
      if (this.pendingAdvance.timer !== null) clearTimeout(this.pendingAdvance.timer);
      finalMatch = this.pendingAdvance.match;
      this.pendingAdvance = null;
    }
    this.abandonedBy = seat;
    this.match = { ...finalMatch, winners: [] };
    this.stateVersion += 1;
    this.opts.onCommit?.();
    this.broadcastState();
    this.broadcast(this.matchOverMessage([]));
  }

  private handlePing(msg: ClientPing): void {
    this.sendTo(msg.playerId, {
      kind: 'pong',
      clientTimestamp: msg.timestamp,
      serverTimestamp: Date.now(),
    });
  }

  private handleMove(msg: ClientMove): void {
    if (this.hand === null) {
      this.sendTo(msg.playerId, {
        kind: 'error',
        code: 'match-not-started',
        message: 'no hand in play',
        seq: msg.seq,
      });
      return;
    }
    if (this.match.winners !== null) {
      this.sendTo(msg.playerId, {
        kind: 'error',
        code: 'match-over',
        message: 'match is concluded',
        seq: msg.seq,
      });
      return;
    }
    if (!this.sinks.has(msg.playerId)) {
      this.sendTo(msg.playerId, {
        kind: 'error',
        code: 'unknown-player',
        message: `playerId ${msg.playerId} not connected`,
        seq: msg.seq,
      });
      return;
    }
    if (this.spectators.has(msg.playerId)) {
      this.sendTo(msg.playerId, {
        kind: 'error',
        code: 'not-your-turn',
        message: `spectator ${msg.playerId} cannot submit moves`,
        seq: msg.seq,
      });
      return;
    }
    // Per-client monotonic seq.
    const lastSeq = this.lastSeqByPlayer.get(msg.playerId) ?? -1;
    if (msg.seq <= lastSeq) {
      this.sendTo(msg.playerId, {
        kind: 'error',
        code: 'out-of-order-seq',
        message: `expected seq > ${lastSeq}, got ${msg.seq}`,
        seq: msg.seq,
      });
      return;
    }
    // Stale-state check — exact optimistic concurrency. An honest client always
    // acts on the last stateVersion it saw, which equals the server's current
    // version; anything else (behind OR a fabricated future version) is rejected.
    //
    // Hearts passing is simultaneous by the rules, but this serializes it: the
    // first pass commit bumps stateVersion, so a second seat's pass built on the
    // pre-commit version is rejected here as stale and the client resubmits on the
    // fresh version. Correctness is unaffected — pass selections stay hidden until
    // all four are in, so their commit ORDER is irrelevant; only the round trip is.
    if (msg.basedOnStateVersion !== this.stateVersion) {
      this.sendTo(msg.playerId, {
        kind: 'error',
        code: 'stale-state',
        message: `client saw stateVersion=${msg.basedOnStateVersion}, server is at ${this.stateVersion}`,
        seq: msg.seq,
      });
      return;
    }
    // The cursor advances before the move is validated: a rejected illegal
    // move consumes its seq, so a retry needs a fresh one (the browser hook
    // and `WsClient` both count per submit, so neither is affected).
    this.lastSeqByPlayer.set(msg.playerId, msg.seq);

    // Verify the move is from the player authorized to act for that seat. For
    // every game this is "you may only move your own seat"; Bridge's
    // controllerForSeat lets the declarer's player submit moves for the dummy
    // seat (declarer plays the dummy). The engine still validates that move.seat
    // is the seat on turn — only WHO may submit it gains this indirection.
    const seat = this.seatFor(msg.playerId);
    const controller = this.opts.def.controllerForSeat
      ? this.opts.def.controllerForSeat(this.hand, msg.move.seat)
      : msg.move.seat;
    if (seat === undefined || seat !== controller) {
      this.sendTo(msg.playerId, {
        kind: 'error',
        code: 'not-your-turn',
        message: `playerId ${msg.playerId} is at seat ${String(seat)}, not authorized to act for seat ${msg.move.seat}`,
        seq: msg.seq,
      });
      return;
    }

    // Validate + apply.
    const result = validateMove(this.opts.def, this.hand, msg.move);
    if (!result.ok) {
      this.sendTo(msg.playerId, {
        kind: 'error',
        code: result.code,
        message: result.message,
        seq: msg.seq,
      });
      return;
    }
    // Compute the ENTIRE transition — including the hand-end finalize and the
    // next deal — before committing any of it. The transports contain a throw
    // to the offending socket, so if finalizeHand/dealHand threw after a
    // partial commit (hand replaced, stateVersion bumped, no broadcast sent),
    // every other client would be silently wedged: their moves all bounce
    // `stale-state` against a version they never received, forever.
    let nextHand = result.state;
    let nextMatch = this.match;
    let versionBump = 1;
    let deferred: { readonly match: MatchState; readonly hand: HandState } | null = null;
    if (nextHand.phase.kind === 'scoring') {
      nextMatch = finalizeHand(this.opts.def, nextHand, this.match);
      if (nextMatch.winners === null) {
        const dealt = this.deal(nextMatch);
        if ((this.opts.handSummaryMs ?? 0) > 0) {
          // Hold the scored hand: commit the scoring state now (against the
          // PRE-hand match, exactly the engine's local shape, so clients project
          // the post-hand totals with finalizeHand the way the local UI does),
          // and defer the finalized match + fresh deal to the timer.
          deferred = { match: nextMatch, hand: dealt };
          nextMatch = this.match;
        } else {
          nextHand = dealt;
          versionBump = 2; // one for the move, one for the fresh deal
        }
      }
    }
    // Take-backs: any move closes a request in progress (the hand it would
    // rewind has moved on); a human's move that leaves the hand in play is
    // remembered so its player can ask to take it back. Not one that showed
    // its player something (a dummy, a kitty, the answer to a call): that move
    // and everything before it stay played, whoever asks.
    this.cancelTakeBack();
    if (nextHand.phase.kind !== 'scoring' && nextHand.handNumber === this.hand.handNumber && !this.botDriven.has(msg.playerId)) {
      this.syncTakeBackHand();
      if (toldMover(this.hand, nextHand, seat)) this.takeBackRing = [];
      else {
        this.takeBackRing.push({ before: this.hand, seat, stateVersion: this.stateVersion });
        if (this.takeBackRing.length > TAKE_BACK_RING) this.takeBackRing.shift();
      }
    }
    this.hand = nextHand;
    this.match = nextMatch;
    this.stateVersion += versionBump;
    if (deferred !== null) this.scheduleAdvance(deferred.match, deferred.hand);
    this.opts.onCommit?.();

    if (nextMatch.winners) {
      // Broadcast final state then matchOver.
      this.broadcastState();
      this.broadcast(this.matchOverMessage(nextMatch.winners));
      return;
    }

    this.broadcastState();
  }

  // ─── Take-backs (wire v8) ───────────────────────────────────────────────

  /** Drop the ring and the counts once the hand on the table is a new one. */
  private syncTakeBackHand(): void {
    const handNumber = this.hand?.handNumber ?? -1;
    if (handNumber !== this.takeBackHand) {
      this.takeBackHand = handNumber;
      this.takeBackRing = [];
      this.takeBackUsed = this.chairs().map(() => 0) as [number, number, number, number];
    }
  }

  /** The newest remembered move by `seat`'s player this hand, if one can be taken back. */
  private takeBackTarget(seat: SeatIndex): TakeBackEntry | null {
    if (this.hand === null || this.hand.phase.kind === 'scoring' || this.match.winners !== null) return null;
    if (this.pendingAdvance !== null) return null;
    this.syncTakeBackHand();
    if (this.takeBackUsed[seat] >= TAKE_BACKS_PER_HAND) return null;
    for (let i = this.takeBackRing.length - 1; i >= 0; i--) {
      if (this.takeBackRing[i]!.seat === seat) return this.takeBackRing[i]!;
    }
    return null;
  }

  /** Every chair at this table, as a tuple to map over. */
  private chairs(): SeatTuple<SeatIndex> {
    return fillSeats(chairCount(this.opts.def), (s) => s);
  }

  /** Public take-back status for `state` / `welcome` (null between hands). */
  private takeBackStatus(): TakeBackStatus | undefined {
    if (this.hand === null || this.match.winners !== null) return undefined;
    this.syncTakeBackHand();
    const seats = this.chairs();
    const p = this.takeBackPending;
    return {
      canRequest: mapSeats(seats, (s) => p === null && this.seatBindings.has(s) && this.takeBackTarget(s) !== null),
      left: mapSeats(seats, (s) => Math.max(0, TAKE_BACKS_PER_HAND - this.takeBackUsed[s])),
      pending:
        p === null
          ? null
          : { from: p.from, awaiting: [...p.awaiting].sort(), timeoutMs: Math.max(0, p.deadline - Date.now()) },
    };
  }

  /** `takeBack` for a welcome, spread in (absent between hands). */
  private takeBackField(): { readonly takeBack?: TakeBackStatus } {
    const takeBack = this.takeBackStatus();
    return takeBack !== undefined ? { takeBack } : {};
  }

  private refuseTakeBack(playerId: PlayerId, message: string): void {
    this.sendTo(playerId, { kind: 'error', code: 'take-back-unavailable', message });
  }

  private handleTakeBackRequest(msg: ClientTakeBackRequest): void {
    const seat = this.seatFor(msg.playerId);
    if (seat === undefined || !this.sinks.has(msg.playerId)) {
      this.refuseTakeBack(msg.playerId, 'only a seated player can ask for a take-back');
      return;
    }
    if (this.takeBackPending !== null) {
      this.refuseTakeBack(msg.playerId, 'a take-back is already being asked');
      return;
    }
    const target = this.takeBackTarget(seat);
    if (target === null) {
      this.refuseTakeBack(msg.playerId, 'nothing of yours to take back this hand');
      return;
    }
    // Every other human at the table is asked; bots, empty seats and players
    // whose connection is down accept (a stand-in bot plays an away seat).
    const presence = this.presence();
    const awaiting = new Set<SeatIndex>();
    for (const [s] of this.seatBindings) {
      if (s !== seat && presence[s] === 'connected') awaiting.add(s);
    }
    if (awaiting.size === 0) {
      this.applyTakeBack(seat, target);
      return;
    }
    const deadline = Date.now() + TAKE_BACK_ANSWER_MS;
    const timer = setTimeout(() => {
      if (this.takeBackPending === null) return;
      this.takeBackPending.timer = null;
      this.cancelTakeBack();
      this.broadcastState();
    }, TAKE_BACK_ANSWER_MS);
    this.takeBackPending = { from: seat, target, awaiting, deadline, timer };
    this.broadcastState();
  }

  private handleTakeBackAnswer(msg: ClientTakeBackAnswer): void {
    const seat = this.seatFor(msg.playerId);
    const p = this.takeBackPending;
    if (seat === undefined || p === null || !p.awaiting.has(seat)) {
      this.refuseTakeBack(msg.playerId, 'no take-back is waiting on your answer');
      return;
    }
    if (!msg.accept) {
      this.cancelTakeBack();
      this.broadcastState();
      return;
    }
    p.awaiting.delete(seat);
    if (p.awaiting.size === 0) {
      this.cancelTakeBack();
      this.applyTakeBack(p.from, p.target);
      return;
    }
    this.broadcastState();
  }

  /** Close the request in progress, if any (no broadcast: the caller sends the state). */
  private cancelTakeBack(): void {
    if (this.takeBackPending?.timer != null) clearTimeout(this.takeBackPending.timer);
    this.takeBackPending = null;
  }

  /** Rewind to before `target` (every move since goes too) and count the ask against `seat`. */
  private applyTakeBack(seat: SeatIndex, target: TakeBackEntry): void {
    const at = this.takeBackRing.indexOf(target);
    if (at < 0) return;
    this.takeBackRing = this.takeBackRing.slice(0, at);
    this.takeBackUsed[seat] += 1;
    this.hand = target.before;
    // A new version, never an old one: clients reject a state that goes backwards.
    this.stateVersion += 1;
    this.opts.onCommit?.();
    this.broadcastState();
  }

  /**
   * Deal the hand after `match`, with the other table attached when the def
   * has one (`GameDef.referenceTable`, Duplicate Bridge (IMPs)). Tacticians
   * play it, the bot that fills empty seats: both tables at one strength, and
   * a deal costs milliseconds, not seconds, on the server.
   */
  private deal(match: MatchState): HandState {
    const dealt = dealHand(this.opts.def, match, this.opts.rng);
    const bot = tacticianBot;
    return withOtherTable(this.opts.def, [bot, bot, bot, bot], dealt);
  }

  /** Arm the hand-summary pause; the timer commits + broadcasts the next hand. */
  private scheduleAdvance(match: MatchState, hand: HandState): void {
    if (this.pendingAdvance?.timer != null) clearTimeout(this.pendingAdvance.timer);
    const timer = setTimeout(() => {
      this.pendingAdvance = null;
      this.hand = hand;
      this.match = match;
      this.stateVersion += 1; // the fresh deal
      this.opts.onCommit?.();
      this.broadcastState();
    }, this.opts.handSummaryMs ?? 0);
    this.pendingAdvance = { timer, match, hand };
  }

  // ─── Helpers ───────────────────────────────────────────────────────────

  private matchOverMessage(winners: readonly SeatIndex[]): ServerMatchOver {
    return this.abandonedBy !== null
      ? {
          kind: 'matchOver',
          winners,
          finalScores: this.match.cumulativeScores,
          reason: 'abandoned',
          abandonedBy: this.abandonedBy,
        }
      : { kind: 'matchOver', winners, finalScores: this.match.cumulativeScores, reason: 'complete' };
  }

  private notifyAudience(): void {
    for (const listener of [...this.audienceListeners]) listener();
  }

  private seatFor(playerId: PlayerId): SeatIndex | undefined {
    for (const [seat, pid] of this.seatBindings) {
      if (pid === playerId) return seat;
    }
    return undefined;
  }

  /**
   * Hand `msg` to `playerId`'s sink. A sink that throws never stops a
   * broadcast: the error goes to `onSinkError`, or is rethrown once every
   * other sink has been served (see `ServerOptions.onSinkError`).
   */
  private sendTo(playerId: PlayerId, msg: ServerMessage): void {
    const sink = this.sinks.get(playerId);
    this.opts.onTrace?.({ direction: 'out', playerId, msg });
    if (sink === undefined) return;
    try {
      sink(msg);
    } catch (err) {
      if (this.opts.onSinkError) {
        this.opts.onSinkError(err, playerId);
      } else if (this.sinkErrors !== null) {
        this.sinkErrors.push({ err, playerId });
      } else {
        throw err;
      }
    }
  }

  /**
   * Start collecting sink errors for a broadcast (when no `onSinkError` hook
   * takes them). Returns whether this call opened the collection — a nested
   * broadcast (a sink that drives the reducer synchronously, as the bot
   * clients in tests do) joins the outer one. Kept as a pair of calls rather
   * than a wrapper so a synchronous client chain costs no extra stack frames
   * per move.
   */
  private beginBroadcast(): boolean {
    if (this.sinkErrors !== null) return false;
    this.sinkErrors = [];
    return true;
  }

  /** Close the collection opened by `beginBroadcast` and surface its first error. */
  private endBroadcast(opened: boolean): void {
    if (!opened) return;
    const first = this.sinkErrors?.[0];
    this.sinkErrors = null;
    if (first !== undefined) throw first.err;
  }

  private broadcast(msg: ServerMessage): void {
    const opened = this.beginBroadcast();
    try {
      for (const playerId of [...this.sinks.keys()]) {
        this.sendTo(playerId, msg);
      }
    } finally {
      this.endBroadcast(opened);
    }
  }

  /**
   * Re-push the current state because only `presence` changed. `except` is a
   * sink that will get the same presence in its own handshake reply and must
   * not see a push before its welcome.
   */
  private broadcastPresence(except?: PlayerId): void {
    this.broadcastState(except);
  }

  private broadcastState(except?: PlayerId): void {
    // One frame per broadcast, no helper: a synchronous bot chain (the test
    // harnesses) nests one broadcast per move, and a whole match played that
    // way already sits within reach of a worker thread's stack.
    const opened = this.beginBroadcast();
    const takeBack = this.takeBackStatus();
    try {
      // Presence is read per send, not once up front: a sink whose socket send
      // throws makes some hosts (the Worker's MatchRoom, the e2e room server)
      // `disconnect()` re-entrantly, and the recipients after it must see the
      // tuple that drop produced, not the one this loop started with.
      for (const [seat, playerId] of this.seatBindings) {
        if (playerId === except) continue;
        this.sendTo(playerId, {
          kind: 'state',
          stateVersion: this.stateVersion,
          match: projectMatch(this.match),
          view: this.hand ? projectHandFor(this.hand, seat) : null,
          presence: this.presence(),
          seatNames: this.seatNames(),
          ...(takeBack !== undefined ? { takeBack } : {}),
          ...this.seatingField(),
        });
      }
      if (this.spectators.size > 0) {
        const spectatorView = this.hand ? projectForSpectator(this.hand) : null;
        const match = projectMatch(this.match);
        for (const playerId of this.spectators) {
          if (playerId === except) continue;
          this.sendTo(playerId, {
            kind: 'state',
            stateVersion: this.stateVersion,
            match,
            view: spectatorView,
            presence: this.presence(),
            seatNames: this.seatNames(),
            ...(takeBack !== undefined ? { takeBack } : {}),
            ...this.seatingField(),
          });
        }
      }
    } finally {
      this.endBroadcast(opened);
    }
  }
}
