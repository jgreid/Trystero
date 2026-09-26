// LocalClient — drives a BotStrategy from server-pushed PlayerView.
//
// Bridges the trust boundary: bot policies consume the engine's `HandState`,
// but a real (untrusted) client only sees a `PlayerView`. We reconstruct a
// minimal HandState from the view that's sufficient for bot decisions:
//   - own hand: as-given
//   - opponents' hands: arrays of correct length filled with placeholders
//     (only their .length is read by determinize-based bots), except that a
//     still-held Whist flipped trump card is seated with its public holder
//     (`trump.flippedCardHolder`), which is also what determinize reads
//   - public state (trump, completedTricks, wonCards, bids, breakStatus):
//     verbatim
//   - phase: mostly verbatim; the 'passing' projection is denormalized back
//     into the engine shape, dropping committed-but-hidden contents.
//
// SpectatorView messages are ignored — bots are seated players. A spectator
// session uses a different client (see `bin/wsdemo.ts` --spectate).

import type {
  GameDef,
  HandState,
  Move,
  PRNG,
  SeatIndex,
} from '../core/types.js';
import { fallbackBid } from '../core/types.js';
import { legalizeBotMove } from '../core/botMove.js';
import type { BotStrategy } from '../bots/index.js';
import { randomCall } from '../bots/random.js';
import type {
  ClientMessage,
  PlayerId,
  PlayerView,
  ProjectedPhase,
  ServerMessage,
  WireVersion,
} from '../wire/types.js';
import { WIRE_VERSION } from '../wire/types.js';
import {
  reconstructStateFromPlayerView,
  seatedOrNull,
} from '../wire/reconstruct.js';

export interface LocalClientOptions {
  readonly playerId: PlayerId;
  readonly bot: BotStrategy;
  readonly send: (msg: ClientMessage) => void;
  readonly rng: PRNG;
  readonly def: GameDef;
  /** Debug log for moves chosen. */
  readonly onAct?: (move: Move) => void;
}

export class LocalClient {
  private seat: SeatIndex | null = null;
  private view: PlayerView | null = null;
  private stateVersion = 0;
  private seq = 0;
  private done = false;
  /** A `bot.prepare` load is in flight; its completion re-runs `tryAct`. */
  private preparing = false;

  constructor(private readonly opts: LocalClientOptions) {}

  /** Send the join handshake. */
  join(): void {
    const msg: ClientMessage = {
      kind: 'join',
      wireVersion: WIRE_VERSION satisfies WireVersion,
      playerId: this.opts.playerId,
    };
    this.opts.send(msg);
  }

  /**
   * Send a rejoin handshake. Only valid after a previous `join` was
   * acknowledged with a seat. The server replies with `welcome` carrying
   * the current state for this seat.
   */
  rejoin(): void {
    this.opts.send({
      kind: 'rejoin',
      wireVersion: WIRE_VERSION satisfies WireVersion,
      playerId: this.opts.playerId,
      lastStateVersion: this.stateVersion,
    });
  }

  /** Process an inbound server message; possibly emit a move. */
  receive(msg: ServerMessage): void {
    switch (msg.kind) {
      case 'welcome':
        this.seat = msg.seat;
        this.view = seatedOrNull(msg.view);
        this.stateVersion = msg.stateVersion;
        this.tryAct();
        return;
      case 'state': {
        // A push at the version we already acted on only changed presence
        // (STAGE3_PROTOCOL "state"): re-deciding would cost a full search and
        // resend a move the server would bounce as stale.
        const repeat = msg.stateVersion === this.stateVersion && this.view !== null;
        this.view = seatedOrNull(msg.view);
        this.stateVersion = msg.stateVersion;
        if (!repeat) this.tryAct();
        return;
      }
      case 'matchOver':
        this.done = true;
        return;
      case 'error':
        // For the demo we don't retry; log via the bot's send sink.
        // In a real client, stale-state would prompt a resync.
        return;
      case 'pong':
        return;
    }
  }

  isDone(): boolean {
    return this.done;
  }

  // ─── Internal ──────────────────────────────────────────────────────────

  private tryAct(): void {
    if (this.done || this.seat === null || this.view === null) return;
    // A bot with a lazily loaded engine (the Strategist at Bridge) gets it
    // before its first move; pushes that land meanwhile only update the view,
    // and the load's completion acts once, on the latest one.
    if (this.preparing) return;
    const loading = this.opts.bot.prepare?.(this.opts.def);
    if (loading) {
      this.preparing = true;
      const resume = (): void => {
        this.preparing = false;
        this.tryAct();
      };
      loading.then(resume, resume);
      return;
    }
    const seat = this.seat;
    const phase = this.view.phase;
    const fakeState = reconstructStateFromPlayerView(this.view);
    // The seat we should produce a move for. Normally our own seat; in Bridge,
    // when we are the declarer and it is the dummy's turn, we act for the dummy.
    const actorSeat = this.actorSeatFor(fakeState, phase, seat);
    if (actorSeat === null) return;
    const candidate = this.decide(fakeState, actorSeat, phase);
    if (!candidate) return;

    // Re-validate the bot's move against the reconstructed state and swap in a
    // guaranteed-legal fallback if it's illegal. Without this an illegal move is
    // rejected by the server (an `error` message this client ignores) and the
    // seat never advances — wedging the match. Validating a seat's OWN move on
    // the reconstruction is exact: own-move legality never depends on opponents'
    // hidden cards. No shipped bot needs this; it's a robustness guard.
    const move = legalizeBotMove(this.opts.def, fakeState, actorSeat, candidate);
    if (!move) return;

    this.opts.onAct?.(move);
    this.opts.send({
      kind: 'move',
      playerId: this.opts.playerId,
      seq: this.seq++,
      basedOnStateVersion: this.stateVersion,
      move,
    });
  }

  /**
   * The seat this client should produce a move for right now, or null. Normally
   * our own seat when it is on turn; for Bridge, when we are the declarer and the
   * dummy is on turn, we act for the dummy seat (declarer plays the dummy).
   */
  private actorSeatFor(state: HandState, phase: ProjectedPhase, mySeat: SeatIndex): SeatIndex | null {
    switch (phase.kind) {
      case 'bidding':
        return phase.bidder === mySeat ? mySeat : null;
      case 'auction':
        return phase.toCall === mySeat ? mySeat : null;
      case 'passing':
        return phase.selections[mySeat].state === 'awaiting' ? mySeat : null;
      case 'playing': {
        const cp = phase.currentPlayer;
        const controller = this.opts.def.controllerForSeat
          ? this.opts.def.controllerForSeat(state, cp)
          : cp;
        return controller === mySeat ? cp : null;
      }
      case 'scoring':
        return null;
    }
  }

  private decide(state: HandState, seat: SeatIndex, phase: ProjectedPhase): Move | null {
    const ctx = { state, def: this.opts.def, seat, rng: this.opts.rng };
    switch (phase.kind) {
      case 'bidding': {
        // A bot without chooseBid uses the shared hook-aware default (0, or 1
        // when the hook forbids 0) rather than a bare 0, which would be rejected
        // for the Oh Hell dealer and — since this client doesn't retry on an
        // error — silently wedge the match.
        const bid = this.opts.bot.chooseBid ? this.opts.bot.chooseBid(ctx) : fallbackBid(phase.hookForbidden);
        return { kind: 'bid', seat, bid };
      }
      case 'auction': {
        const call = this.opts.bot.chooseCall ? this.opts.bot.chooseCall(ctx) : randomCall(ctx);
        return { kind: 'call', seat, call };
      }
      case 'passing': {
        const cards = this.opts.bot.choosePass
          ? this.opts.bot.choosePass(ctx)
          : (state.hands[seat] ?? []).slice(0, this.opts.def.passing?.passSize ?? 0);
        return { kind: 'passSelect', seat, cards };
      }
      case 'playing': {
        const card = this.opts.bot.chooseCard(ctx);
        return { kind: 'play', seat, card };
      }
      case 'scoring':
        return null;
    }
  }

}
