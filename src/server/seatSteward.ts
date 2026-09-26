// Seat steward — keeps a table playable when a seated human goes away.
//
// The reference server keeps a dropped player's seat binding so a `rejoin`
// resumes it (STAGE3_PROTOCOL "Trust model"). That is right for a Wi-Fi blip
// and wrong for a closed laptop: with no one behind the seat, the other three
// wait forever. The steward is the host's policy for that gap:
//
//   1. A seated human's transport drops → the host calls `noteDisconnect`;
//      the steward arms a grace timer (`awayGraceMs`) and the table sees the
//      seat as `away` (InProcessServer presence).
//   2. The grace expires with nobody back → a stand-in bot takes the seat
//      UNDER THE SAME playerId: the server marks the id bot-driven, a paced
//      `LocalClient` attaches as its sink and `rejoin`s, and play continues.
//      No seat binding changes, no wire message is added.
//   3. The human's transport returns → the host calls `noteReconnect` before
//      re-attaching its sink; the stand-in is stopped (its queued move
//      dropped) and detached (sink and bot mark together), so the human's
//      own `rejoin` lands on a seat that is theirs again. A return inside
//      the grace just cancels the timer.
//
// A mid-match `leave` (wire v3) skips the grace: the player said they are
// going, so the server keeps the seat and tells the steward (`onSeatLeft`),
// and a stand-in takes it at once. Coming back later under the same id still
// supersedes the stand-in.
//
// After a host restart every seated human is away until they reconnect, so
// `armAllAway` starts the grace for each of them; the ones who come back
// cancel it, the rest get stand-ins. Which seats are fill bots is the host's
// knowledge (they are marked bot-driven as they re-seat), and the steward
// never touches them. A concluded match gets no stand-in: there is nothing
// left to play, and the result screen should not show a seat as `bot`.
//
// Known gap: a lone human with three fill bots who goes away gets a stand-in
// too, and the four bots play the match out to nobody until the host's idle
// sweep. Deferring the takeover while no one else is at the table is a
// product call still open (V3_HARDENING_PLAN B2).
//
// Timers use the host's `setTimeout` (a Durable Object's, Node's); vitest's
// fake timers drive them in tests. Nothing here is persisted — a restored
// room re-arms from the presence it can see.

import type { GameDef, SeatIndex } from '../core/types.js';
import type { BotStrategy } from '../bots/types.js';
import { tacticianBot } from '../bots/tactician.js';
import { mulberry32 } from '../modules/prng.js';
import type { PlayerId } from '../wire/types.js';
import type { InProcessServer } from './InProcessServer.js';
import { pacedBotClient, type PacedBotClient } from './botFill.js';

export interface SeatStewardOptions {
  readonly def: GameDef;
  /**
   * How long an away seat waits for its player before a stand-in takes it.
   * `0` takes over on the next timer tick (tests). A phone locking for a
   * moment must not lose its seat: keep this well above a reconnect cycle.
   */
  readonly awayGraceMs: number;
  /** Seeds the stand-ins' decision RNGs (one derived stream per takeover). */
  readonly seed: number;
  /** Stand-in policy. Defaults to the Tactician, like bot fill. */
  readonly strategy?: BotStrategy;
  /** Pacing of the stand-in's moves; defaults to 0 (next tick). */
  readonly moveDelayMs?: number;
  /** Called when the server throws while handling a stand-in's message. */
  readonly onError?: (err: unknown, playerId: PlayerId) => void;
  /** Observability: a stand-in took `seat` for `playerId`. */
  readonly onTakeover?: (playerId: PlayerId, seat: SeatIndex) => void;
  /** Observability: the human behind `playerId` is back; the stand-in stopped. */
  readonly onStandDown?: (playerId: PlayerId, seat: SeatIndex) => void;
}

export interface SeatStewardHandle {
  /**
   * A transport for `playerId` dropped. Arms the grace when the id is a seated
   * human; ignored for spectators, strangers, bot-driven ids, a seat whose
   * grace is already running, and a concluded match.
   */
  noteDisconnect(playerId: PlayerId): void;
  /**
   * A transport for `playerId` is (re)attaching. Cancels a running grace or
   * stops a stand-in and unmarks the id. Call BEFORE `server.connect`, so the
   * stand-in's sink is gone before the human's replaces it.
   */
  noteReconnect(playerId: PlayerId): void;
  /** After a restore: arm the grace for every seated, non-bot id with no sink. */
  armAllAway(): void;
  /** Ids currently driven by a stand-in. */
  standingIn(): readonly PlayerId[];
  isStandingIn(playerId: PlayerId): boolean;
  /** Cancel every grace and stop every stand-in (room teardown). */
  stop(): void;
}

export function attachSeatSteward(server: InProcessServer, opts: SeatStewardOptions): SeatStewardHandle {
  const strategy = opts.strategy ?? tacticianBot;
  const graces = new Map<PlayerId, ReturnType<typeof setTimeout>>();
  const standIns = new Map<PlayerId, PacedBotClient>();
  let takeovers = 0;
  let stopped = false;

  const cancelGrace = (playerId: PlayerId): void => {
    const t = graces.get(playerId);
    if (t === undefined) return;
    clearTimeout(t);
    graces.delete(playerId);
  };

  const takeover = (playerId: PlayerId): void => {
    graces.delete(playerId);
    if (stopped || server.isOver()) return;
    const seat = server.seatOf(playerId);
    // Left, or came back through a path that never told us: nothing to do.
    if (seat === undefined || server.isConnected(playerId) || server.isBotDriven(playerId)) return;
    takeovers += 1;
    const paced = pacedBotClient(server, {
      playerId,
      strategy,
      rng: mulberry32((opts.seed ^ (takeovers * 0x9e3779b9)) >>> 0),
      def: opts.def,
      moveDelayMs: opts.moveDelayMs ?? 0,
      ...(opts.onError ? { onError: opts.onError } : {}),
    });
    standIns.set(playerId, paced);
    // The id is already bound: the server routes this as a resume and the
    // welcome carries the seat's current view, so the bot acts if it is on
    // turn.
    paced.client.rejoin();
    opts.onTakeover?.(playerId, seat);
  };

  const noteDisconnect = (playerId: PlayerId): void => {
    if (stopped || server.isOver()) return;
    if (server.seatOf(playerId) === undefined) return;
    if (server.isBotDriven(playerId) || standIns.has(playerId) || graces.has(playerId)) return;
    graces.set(
      playerId,
      setTimeout(() => takeover(playerId), opts.awayGraceMs),
    );
  };

  // A mid-match `leave`: no grace — the player said they are going.
  const offSeatLeft = server.onSeatLeft((playerId) => {
    if (stopped || standIns.has(playerId) || server.isBotDriven(playerId)) return;
    cancelGrace(playerId);
    takeover(playerId);
  });

  return {
    noteDisconnect,
    noteReconnect(playerId) {
      cancelGrace(playerId);
      const standIn = standIns.get(playerId);
      if (standIn === undefined) return;
      standIns.delete(playerId);
      standIn.stop();
      // Sink and mark go together: the seat reads `away` until the human's
      // own sink attaches a moment later.
      server.detachBot(playerId);
      const seat = server.seatOf(playerId);
      if (seat !== undefined) opts.onStandDown?.(playerId, seat);
    },
    armAllAway() {
      for (const [, pid] of server.seatedPlayers()) {
        if (!server.isConnected(pid)) noteDisconnect(pid);
      }
    },
    standingIn() {
      return [...standIns.keys()];
    },
    isStandingIn(playerId) {
      return standIns.has(playerId);
    },
    stop() {
      stopped = true;
      offSeatLeft();
      for (const t of graces.values()) clearTimeout(t);
      graces.clear();
      for (const [pid, s] of standIns) {
        s.stop();
        server.detachBot(pid);
      }
      standIns.clear();
    },
  };
}
