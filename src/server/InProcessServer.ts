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

import type {
  GameDef,
  HandState,
  MatchState,
  PRNG,
  SeatIndex,
} from '../core/types.js';
import { SEATS } from '../core/types.js';
import { dealHand, finalizeHand, makeMatch } from '../core/engine.js';
import { isSeedablePrng, mulberry32 } from '../modules/prng.js';
import {
  WIRE_VERSION,
  projectForSpectator,
  projectHandFor,
  projectMatch,
  validateMove,
} from '../wire/index.js';
import type {
  ClientJoin,
  ClientLeave,
  ClientMessage,
  ClientMove,
  ClientPing,
  ClientRejoin,
  ClientSpectate,
  PlayerId,
  ServerMessage,
} from '../wire/types.js';

export type ServerSink = (msg: ServerMessage) => void;

export interface ServerOptions {
  readonly def: GameDef;
  readonly rng: PRNG;
  readonly targetScore?: number;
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
}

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
  /**
   * The next hand, already finalized + dealt, waiting out the hand-summary
   * pause. Computed eagerly at the hand-ending move so the timer can't throw
   * (dealHand/finalizeHand have already run) and the RNG is consumed in the
   * same order as the synchronous path.
   */
  private pendingAdvance: {
    /** null once `dispose()` has cancelled the timer; the data stays. */
    timer: ReturnType<typeof setTimeout> | null;
    readonly match: MatchState;
    readonly hand: HandState;
  } | null = null;

  constructor(private readonly opts: ServerOptions) {
    this.match = makeMatch(opts.def, opts.targetScore !== undefined ? { targetScore: opts.targetScore } : undefined);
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
      rng: isSeedablePrng(this.opts.rng) ? this.opts.rng.state() : null,
      pendingAdvance:
        this.pendingAdvance !== null
          ? { match: this.pendingAdvance.match, hand: this.pendingAdvance.hand }
          : null,
    };
  }

  /**
   * Subscribe a client (seated player OR spectator). Must precede any
   * further messages from the client. For a reconnect, the same playerId
   * that was previously bound to a seat can `connect` again with a fresh
   * sink, then send `rejoin` to receive current state.
   */
  connect(playerId: PlayerId, sink: ServerSink): void {
    this.sinks.set(playerId, sink);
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
    }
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
      case 'move':
        this.handleMove(msg);
        return;
      case 'ping':
        this.handlePing(msg);
        return;
    }
  }

  /** Whether the match has assigned all four seats. */
  isReady(): boolean {
    return this.seatBindings.size === 4;
  }

  /** Number of seats currently bound to players (0–4). */
  seatedCount(): number {
    return this.seatBindings.size;
  }

  /** Whether the match has concluded. */
  isOver(): boolean {
    return this.match.winners !== null;
  }

  /** Read-only access to current match state (for demos / inspection). */
  getMatch(): MatchState {
    return this.match;
  }

  /** Read-only count of active spectator subscriptions. */
  spectatorCount(): number {
    return this.spectators.size;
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
    if (this.seatBindings.size >= 4) {
      this.sendTo(msg.playerId, {
        kind: 'error',
        code: 'table-full',
        message: 'all seats filled',
      });
      return;
    }
    // Assign the next free seat.
    let seat: SeatIndex | undefined;
    for (const s of SEATS) {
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

    // If we're now full, deal hand 1.
    if (this.seatBindings.size === 4 && this.hand === null) {
      this.hand = dealHand(this.opts.def, this.match, this.opts.rng);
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
    });

    // Once full, push initial state to all four — they need it to act.
    if (this.seatBindings.size === 4 && this.hand) {
      this.broadcastState();
    }

    // A seat can be free post-conclusion (a `leave` after the match ends), so
    // a fresh join can land in a concluded match. Replay the matchOver just
    // like rejoin/spectate do — otherwise the newcomer gets a welcome and then
    // silence: no move is ever accepted (`match-over`) and clients that key
    // "done" off this message (WsClient.done$, LocalClient.isDone) hang.
    if (this.match.winners !== null) {
      this.sendTo(msg.playerId, {
        kind: 'matchOver',
        winners: this.match.winners,
        finalScores: this.match.cumulativeScores,
      });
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
    if (this.lastSeqByPlayer.delete(msg.playerId)) this.opts.onCommit?.();
    this.sendTo(msg.playerId, {
      kind: 'welcome',
      wireVersion: WIRE_VERSION,
      seat,
      playerId: msg.playerId,
      stateVersion: this.stateVersion,
      resumed: true,
      match: projectMatch(this.match),
      view: this.hand ? projectHandFor(this.hand, seat) : null,
    });
    // If the match has already concluded, replay the matchOver so a fresh
    // reconnect can render the terminal screen rather than hanging.
    if (this.match.winners !== null) {
      this.sendTo(msg.playerId, {
        kind: 'matchOver',
        winners: this.match.winners,
        finalScores: this.match.cumulativeScores,
      });
    }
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
    this.sendTo(msg.playerId, {
      kind: 'welcome',
      wireVersion: WIRE_VERSION,
      seat: null,
      playerId: msg.playerId,
      stateVersion: this.stateVersion,
      resumed: false,
      match: projectMatch(this.match),
      view: this.hand ? projectForSpectator(this.hand) : null,
    });
    // If the match has already concluded, replay the matchOver so a
    // spectator that joins post-game sees the result.
    if (this.match.winners !== null) {
      this.sendTo(msg.playerId, {
        kind: 'matchOver',
        winners: this.match.winners,
        finalScores: this.match.cumulativeScores,
      });
    }
  }

  private handleLeave(msg: ClientLeave): void {
    // `leave` frees the seat unconditionally, even mid-hand. This is a
    // deliberate reference-server simplification: with no server-side bot
    // backfill, a freed seat mid-hand stalls turn progression until a NEW
    // player `join`s and takes that seat (handleJoin assigns the lowest free
    // seat) and resumes play. A client that only wants to pause should drop the
    // transport (a `disconnect`, which keeps the binding for `rejoin`) rather
    // than `leave`. Production deployments that need graceful mid-hand exit
    // should add bot backfill or a match-abort transition (see STAGE3_PROTOCOL).
    let changed = false;
    for (const [seat, pid] of this.seatBindings) {
      if (pid === msg.playerId) {
        this.seatBindings.delete(seat);
        changed = true;
      }
    }
    this.spectators.delete(msg.playerId);
    this.sinks.delete(msg.playerId);
    // `leave` is a clean exit that frees the seat — drop the per-player seq
    // cursor too. Otherwise a later re-`join` under the same playerId (whose
    // fresh client resets seq to 0) would have its first move rejected as
    // `out-of-order-seq` against the stale cursor, and the map would grow
    // unbounded across churned players. (A transport `disconnect` keeps the
    // cursor so an in-session `rejoin` stays monotonic — only `leave` clears.)
    if (this.lastSeqByPlayer.delete(msg.playerId)) changed = true;
    // Only a real change commits: a `leave` from an unseated id (a spectator,
    // a socket that never joined) must not cost the host a snapshot + write.
    if (changed) this.opts.onCommit?.();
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
        const dealt = dealHand(this.opts.def, nextMatch, this.opts.rng);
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
    this.hand = nextHand;
    this.match = nextMatch;
    this.stateVersion += versionBump;
    if (deferred !== null) this.scheduleAdvance(deferred.match, deferred.hand);
    this.opts.onCommit?.();

    if (nextMatch.winners) {
      // Broadcast final state then matchOver.
      this.broadcastState();
      this.broadcast({
        kind: 'matchOver',
        winners: nextMatch.winners,
        finalScores: nextMatch.cumulativeScores,
      });
      return;
    }

    this.broadcastState();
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

  private seatFor(playerId: PlayerId): SeatIndex | undefined {
    for (const [seat, pid] of this.seatBindings) {
      if (pid === playerId) return seat;
    }
    return undefined;
  }

  private sendTo(playerId: PlayerId, msg: ServerMessage): void {
    const sink = this.sinks.get(playerId);
    this.opts.onTrace?.({ direction: 'out', playerId, msg });
    sink?.(msg);
  }

  private broadcast(msg: ServerMessage): void {
    for (const playerId of this.sinks.keys()) {
      this.sendTo(playerId, msg);
    }
  }

  private broadcastState(): void {
    for (const [seat, playerId] of this.seatBindings) {
      this.sendTo(playerId, {
        kind: 'state',
        stateVersion: this.stateVersion,
        match: projectMatch(this.match),
        view: this.hand ? projectHandFor(this.hand, seat) : null,
      });
    }
    if (this.spectators.size > 0) {
      const spectatorView = this.hand ? projectForSpectator(this.hand) : null;
      const match = projectMatch(this.match);
      for (const playerId of this.spectators) {
        this.sendTo(playerId, {
          kind: 'state',
          stateVersion: this.stateVersion,
          match,
          view: spectatorView,
        });
      }
    }
  }
}
