// LocalClient — drives a BotStrategy from server-pushed PlayerView.
//
// Bridges the trust boundary: bot policies consume the engine's `HandState`,
// but a real (untrusted) client only sees a `PlayerView`. We reconstruct a
// minimal HandState from the view that's sufficient for bot decisions:
//   - own hand: as-given
//   - an exposed Bridge dummy's hand: the real cards (public after the
//     opening lead; the declarer's bot plays from it)
//   - every other hand: an array of the correct length filled with
//     placeholders (determinize-based bots read only its .length), except
//     that a still-held Whist-family flipped trump card is seated with its
//     public holder (`trump.flippedCardHolder`). Determinize seats that card
//     from the same stamp, never by scanning placeholder hands.
//   - public state (trump, completedTricks, wonCards, bids, breakStatus,
//     contract / auction / vulnerability): verbatim
//   - the Hearts pass log: our OWN entry only (`PlayerView.ownPass`, C9), so a
//     remote bot's determinization seats the cards it passed, as a local one
//     does; another seat's pass never reaches a client
//   - phase: mostly verbatim; the 'passing' projection is denormalized back
//     into the engine shape, dropping committed-but-hidden contents.
//
// SpectatorView messages are ignored — bots are seated players. A spectator
// session uses a different client (see `bin/wsdemo.ts` --spectate).

import type {
  BiddingAgreements,
  GameDef,
  HandState,
  Move,
  PRNG,
  SeatIndex,
} from '../core/types.js';
import { usesBiddingSystems } from '../core/types.js';
import { tableStyles } from '../bots/tableStyles.js';
import { playsDown } from '../bots/form.js';
import { chooseMoveForPhase, fallbackMove, legalizeBotMove } from '../core/botMove.js';
import type { BotStrategy } from '../bots/index.js';
import type {
  ClientMessage,
  PlayerId,
  PlayerView,
  ProjectedPhase,
  SeatPresence,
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
  /**
   * The bot one level below `bot`, for a regular in one of its worst games
   * (bots/form.ts): played instead of `bot` while the seat's name and the
   * table say so. Absent: the seat always plays `bot`.
   */
  readonly lower?: BotStrategy;
  readonly send: (msg: ClientMessage) => void;
  readonly rng: PRNG;
  readonly def: GameDef;
  /** A display name to join under (a bot fill's regular); absent joins unnamed. */
  readonly name?: string;
  /**
   * The strategy threw while deciding. The client plays the guaranteed-legal
   * fallback for the phase instead, so a bot's bug costs one poor move, not
   * the table (a seat that never moves stalls the other three for good).
   */
  readonly onBotError?: (err: unknown) => void;
}

export class LocalClient {
  private seat: SeatIndex | null = null;
  private view: PlayerView | null = null;
  private stateVersion = 0;
  private seq = 0;
  private done = false;
  /** A `bot.prepare` load is in flight; its completion re-runs `tryAct`. */
  private preparing = false;
  /**
   * Who sits where, as the server last said (public: every client is told).
   * A pair of bots bids in the styles its names draw (bots/tableStyles.ts),
   * the same styles a screen at this table works out for its explanations.
   */
  private presence: readonly SeatPresence[] | null = null;
  private seatNames: readonly (string | null)[] | null = null;

  constructor(private readonly opts: LocalClientOptions) {}

  /** Send the join handshake. */
  join(): void {
    const msg: ClientMessage = {
      kind: 'join',
      wireVersion: WIRE_VERSION satisfies WireVersion,
      playerId: this.opts.playerId,
      ...(this.opts.name !== undefined ? { displayName: this.opts.name } : {}),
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
        this.noteTable(msg);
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
        this.noteTable(msg);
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
    const loading = this.opts.bot.prepare?.(this.opts.def) ?? this.opts.lower?.prepare?.(this.opts.def);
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
    let candidate: Move | null;
    try {
      candidate = this.decide(fakeState, actorSeat);
    } catch (err) {
      // A throwing strategy is a bug in the bot, not a reason to leave the
      // seat silent: report it and play the safe move for the phase.
      this.opts.onBotError?.(err);
      candidate = fallbackMove(this.opts.def, fakeState, actorSeat);
    }
    if (!candidate) return;

    // Re-validate the bot's move against the reconstructed state and swap in a
    // guaranteed-legal fallback if it's illegal. Without this an illegal move is
    // rejected by the server (an `error` message this client ignores) and the
    // seat never advances — wedging the match. Validating a seat's OWN move on
    // the reconstruction is exact: own-move legality never depends on opponents'
    // hidden cards. No shipped bot needs this; it's a robustness guard.
    const move = legalizeBotMove(this.opts.def, fakeState, actorSeat, candidate);
    if (!move) return;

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
      case 'trumpSelection':
        return phase.toAct === mySeat ? mySeat : null;
      case 'briefing':
        return phase.toAct === mySeat ? mySeat : null;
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

  private noteTable(msg: { readonly presence?: readonly SeatPresence[]; readonly seatNames?: readonly (string | null)[] }): void {
    if (msg.presence !== undefined) this.presence = msg.presence;
    if (msg.seatNames !== undefined) this.seatNames = msg.seatNames;
  }

  /** The table's bidding agreements: Standard American all round, each bot pair in its own styles. */
  private agreements(): BiddingAgreements | undefined {
    const presence = this.presence;
    if (presence === null || !usesBiddingSystems(this.opts.def)) return undefined;
    const styles = tableStyles(this.seatNames, (seat) => presence[seat] === 'bot', this.opts.def.partnerships);
    return styles ? { systems: ['sa', 'sa'], styles } : undefined;
  }

  /** The bot that plays this seat now: `lower` in one of its regular's worst games, unless it partners a person. */
  private strategyFor(seat: SeatIndex): BotStrategy {
    const { lower, def } = this.opts;
    const presence = this.presence;
    if (lower === undefined || presence === null) return this.opts.bot;
    return playsDown(def.id, this.seatNames, (s) => presence[s] === 'bot', def.partnerships, seat) ? lower : this.opts.bot;
  }

  private decide(state: HandState, seat: SeatIndex): Move | null {
    // The shared driver (C4): a bot without chooseBid bids the hook-aware
    // default rather than a bare 0, which the Oh Hell dealer may not bid —
    // and since this client doesn't retry on an error, would wedge the match.
    const agreements = this.agreements();
    return chooseMoveForPhase(this.strategyFor(this.seat ?? seat), { state, def: this.opts.def, seat, rng: this.opts.rng, ...(agreements ? { agreements } : {}) });
  }


}
