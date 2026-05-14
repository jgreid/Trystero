// LocalClient — drives a BotStrategy from server-pushed PlayerView.
//
// Bridges the trust boundary: bot policies consume the engine's `HandState`,
// but a real (untrusted) client only sees a `PlayerView`. We reconstruct a
// minimal HandState from the view that's sufficient for bot decisions:
//   - own hand: as-given
//   - opponents' hands: arrays of correct length filled with placeholders
//     (only their .length is read by determinize-based bots)
//   - public state (trump, completedTricks, wonCards, bids, breakStatus):
//     verbatim
//   - phase: mostly verbatim; the 'passing' projection is denormalized back
//     into the engine shape, dropping committed-but-hidden contents.
//
// SpectatorView messages are ignored — bots are seated players. A spectator
// session uses a different client (see `bin/wsdemo.ts` --spectate).

import type {
  Card,
  GameDef,
  HandPhase,
  HandState,
  Move,
  PRNG,
  PassingState,
  SeatIndex,
  SeatTuple,
} from '../core/types.js';
import type { BotStrategy } from '../bots/index.js';
import type {
  AnyView,
  ClientMessage,
  MatchView,
  PlayerId,
  PlayerView,
  ProjectedPhase,
  ServerMessage,
  WireVersion,
} from '../wire/types.js';
import { WIRE_VERSION } from '../wire/types.js';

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
  private match: MatchView | null = null;
  private stateVersion = 0;
  private seq = 0;
  private done = false;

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
        this.match = msg.match;
        this.view = seatedOrNull(msg.view);
        this.stateVersion = msg.stateVersion;
        this.tryAct();
        return;
      case 'state':
        this.match = msg.match;
        this.view = seatedOrNull(msg.view);
        this.stateVersion = msg.stateVersion;
        this.tryAct();
        return;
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
    const seat = this.seat;
    const phase = this.view.phase;
    if (!this.isMyTurn(phase, seat)) return;

    const fakeState = this.reconstructState(this.view);
    const move = this.decide(fakeState, seat, phase);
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

  private isMyTurn(phase: ProjectedPhase, seat: SeatIndex): boolean {
    switch (phase.kind) {
      case 'bidding':
        return phase.bidder === seat;
      case 'passing':
        return phase.selections[seat].state === 'awaiting';
      case 'playing':
        return phase.currentPlayer === seat;
      case 'scoring':
        return false;
    }
  }

  private decide(state: HandState, seat: SeatIndex, phase: ProjectedPhase): Move | null {
    const ctx = { state, def: this.opts.def, seat, rng: this.opts.rng };
    switch (phase.kind) {
      case 'bidding': {
        const bid = this.opts.bot.chooseBid ? this.opts.bot.chooseBid(ctx) : 0;
        return { kind: 'bid', seat, bid };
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

  /**
   * Build an engine HandState from a server-projected PlayerView. The bot
   * only reads its own hand + public history, so opponents' hand contents
   * can be placeholders. Determinizing bots (Forecaster, Strategist) read
   * opponent hand *sizes*; we preserve those via correctly-sized arrays.
   */
  private reconstructState(view: PlayerView): HandState {
    const seat = view.seat;
    const fill = (size: number): readonly Card[] =>
      Array.from({ length: size }, (_, i) => placeholderCard(i));
    const hands: SeatTuple<readonly Card[]> = [
      seat === 0 ? view.hand : fill(view.handSizes[0]),
      seat === 1 ? view.hand : fill(view.handSizes[1]),
      seat === 2 ? view.hand : fill(view.handSizes[2]),
      seat === 3 ? view.hand : fill(view.handSizes[3]),
    ];
    return {
      handNumber: view.handNumber,
      dealer: view.dealer,
      hands,
      wonCards: view.wonCards,
      trump: view.trump,
      breakStatus: view.breakStatus,
      completedTricks: view.completedTricks,
      bids: view.bids,
      phase: this.reconstructPhase(view.phase, seat),
    };
  }

  private reconstructPhase(phase: ProjectedPhase, seat: SeatIndex): HandPhase {
    switch (phase.kind) {
      case 'bidding':
      case 'playing':
      case 'scoring':
        return phase;
      case 'passing': {
        // The bot only needs to know its own selection. Committed slots on
        // other seats become `null` (engine shape can't represent
        // "selected-but-hidden", but the bot doesn't care).
        const sel = phase.selections;
        const own = sel[seat];
        const ownCards: readonly Card[] | null = own.state === 'visible' ? own.cards : null;
        const selections: SeatTuple<readonly Card[] | null> = [
          seat === 0 ? ownCards : null,
          seat === 1 ? ownCards : null,
          seat === 2 ? ownCards : null,
          seat === 3 ? ownCards : null,
        ];
        const pass: PassingState = { direction: phase.direction, selections };
        return { kind: 'passing', pass };
      }
    }
  }
}

/**
 * Bots can only act from a seated view; a spectator-shaped welcome/state
 * means our seat assignment is null and there's nothing to do.
 */
function seatedOrNull(view: AnyView | null): PlayerView | null {
  if (view === null) return null;
  return view.kind === 'seated' ? view : null;
}

const placeholderCard = (idx: number): Card => ({
  suit: 'jester',
  rank: 0,
  id: `__placeholder-${idx}`,
});
