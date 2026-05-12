// In-process reference server.
//
// Encapsulates the server-authoritative reducer pattern documented in
// STAGE3_PROTOCOL.md: clients send `ClientMessage`, the server applies via
// `validateMove` + `applyMove`, broadcasts projected state via callbacks.
// No transport — clients are objects with synchronous callbacks. A real
// Workers / WebSocket implementation swaps the I/O while keeping the
// reducer identical.

import type {
  GameDef,
  HandState,
  MatchState,
  PRNG,
  SeatIndex,
} from '../core/types.js';
import { SEATS } from '../core/types.js';
import { dealHand, finalizeHand, makeMatch } from '../core/engine.js';
import {
  WIRE_VERSION,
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
}

export type TraceEvent =
  | { readonly direction: 'in'; readonly msg: ClientMessage }
  | { readonly direction: 'out'; readonly playerId: PlayerId; readonly msg: ServerMessage };

export class InProcessServer {
  private match: MatchState;
  private hand: HandState | null = null;
  private stateVersion = 0;

  private readonly sinks = new Map<PlayerId, ServerSink>();
  private readonly seatBindings = new Map<SeatIndex, PlayerId>();
  private readonly lastSeqByPlayer = new Map<PlayerId, number>();

  constructor(private readonly opts: ServerOptions) {
    this.match = makeMatch(opts.def, opts.targetScore !== undefined ? { targetScore: opts.targetScore } : undefined);
  }

  /** Subscribe a client. Must precede any further messages from the client. */
  connect(playerId: PlayerId, sink: ServerSink): void {
    this.sinks.set(playerId, sink);
  }

  /** Disconnect a client. (The seat itself isn't reassigned in this demo.) */
  disconnect(playerId: PlayerId): void {
    this.sinks.delete(playerId);
  }

  /** Drive the reducer with one incoming message. */
  handle(msg: ClientMessage): void {
    this.opts.onTrace?.({ direction: 'in', msg });
    switch (msg.kind) {
      case 'join':
        this.handleJoin(msg);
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

  /** Whether the match has concluded. */
  isOver(): boolean {
    return this.match.winners !== null;
  }

  /** Read-only access to current match state (for demos / inspection). */
  getMatch(): MatchState {
    return this.match;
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
    if (this.seatBindings.size >= 4) {
      this.sendTo(msg.playerId, {
        kind: 'error',
        code: 'match-not-started',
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
      this.sendTo(msg.playerId, { kind: 'error', code: 'match-not-started', message: 'no seat' });
      return;
    }
    this.seatBindings.set(seat, msg.playerId);

    // If we're now full, deal hand 1.
    if (this.seatBindings.size === 4 && this.hand === null) {
      this.hand = dealHand(this.opts.def, this.match, this.opts.rng);
      this.stateVersion++;
    }

    this.sendTo(msg.playerId, {
      kind: 'welcome',
      wireVersion: WIRE_VERSION,
      seat,
      playerId: msg.playerId,
      stateVersion: this.stateVersion,
      match: projectMatch(this.match),
      hand: this.hand ? projectHandFor(this.hand, seat) : null,
    });

    // Once full, push initial state to all four — they need it to act.
    if (this.seatBindings.size === 4 && this.hand) {
      this.broadcastState();
    }
  }

  private handleLeave(msg: ClientLeave): void {
    for (const [seat, pid] of this.seatBindings) {
      if (pid === msg.playerId) this.seatBindings.delete(seat);
    }
    this.sinks.delete(msg.playerId);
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
    // Stale-state check.
    if (msg.basedOnStateVersion < this.stateVersion) {
      this.sendTo(msg.playerId, {
        kind: 'error',
        code: 'stale-state',
        message: `client saw stateVersion=${msg.basedOnStateVersion}, server is at ${this.stateVersion}`,
        seq: msg.seq,
      });
      return;
    }
    this.lastSeqByPlayer.set(msg.playerId, msg.seq);

    // Verify the move is from the right seat.
    const seat = this.seatFor(msg.playerId);
    if (seat === undefined || seat !== msg.move.seat) {
      this.sendTo(msg.playerId, {
        kind: 'error',
        code: 'not-your-turn',
        message: `playerId ${msg.playerId} is at seat ${String(seat)}, move claims seat ${msg.move.seat}`,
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
    this.hand = result.state;
    this.stateVersion++;

    // Hand-end → finalize, then deal next or end match.
    if (this.hand.phase.kind === 'scoring') {
      this.match = finalizeHand(this.opts.def, this.hand, this.match);
      if (this.match.winners) {
        // Broadcast final state then matchOver.
        this.broadcastState();
        this.broadcast({
          kind: 'matchOver',
          winners: this.match.winners,
          finalScores: this.match.cumulativeScores,
        });
        return;
      }
      this.hand = dealHand(this.opts.def, this.match, this.opts.rng);
      this.stateVersion++;
    }

    this.broadcastState();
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
        hand: this.hand ? projectHandFor(this.hand, seat) : null,
      });
    }
  }
}
