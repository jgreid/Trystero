// MatchRoom — Durable Object that owns one trick-taking match.
//
// Wraps the Stage 3 InProcessServer with a standard WebSocket per-DO
// pattern: the DO stays alive while it is connected AND active, the
// InProcessServer's match state (current hand, scores, seat bindings,
// stateVersion) lives in-memory throughout, and broadcasts naturally
// reach every connected client because their sinks are real closures.
//
// One MatchRoom per (gameId, matchId). The Worker (../index.ts) routes
// /match/:gameId/:matchId/ws → idFromName(`${gameId}:${matchId}`).
//
// State persistence model: in-memory only. Match state lives in the DO
// instance and survives mid-match transport drops (the wire protocol's
// `rejoin` reconnects on the same instance). It is lost on a hard restart
// with no connected clients — a deploy, or the idle-timeout alarm evicting
// a room after IDLE_TIMEOUT_MS of *inbound-message* silence (see `alarm()`
// below) — which restarts the match from scratch, acceptable for short
// trick-taking matches. Note that idle eviction keys off message silence,
// not raw connection liveness, so it is itself a mid-match state-loss path:
// a room with connected-but-silent sockets can be evicted. Browser clients
// send a periodic keepalive `ping` (see the UI's useRemoteMatch) so an active
// table stays well inside the timeout even during slow human turns.
//
// Hibernation deliberately NOT used: the Hibernation API requires the
// in-memory server state to be reconstructible from serialized data,
// which would mean snapshotting the full InProcessServer (match, hand,
// stateVersion, seatBindings) into DurableObjectStorage on every move.
// That's a real implementation, deferred.
//
// Future work to enable hibernation safely:
//   - Add (de)serialization to InProcessServer covering match, hand,
//     stateVersion, seatBindings, lastSeqByPlayer.
//   - Persist on every state mutation.
//   - In the constructor, restore from storage before any fetch() runs.
//   - In webSocketMessage, route to the rehydrated server using the
//     attachment-stored playerId.

import { InProcessServer } from '../../src/server/InProcessServer.js';
import { fillSeatsWithBots, type BotFillHandle } from '../../src/server/botFill.js';
import { decodeClient, encodeServer, MAX_WIRE_BYTES } from '../../src/wire/serialize.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { GAMES } from '../../src/games/index.js';
import type { GameDef } from '../../src/core/types.js';
import type { ServerMessage } from '../../src/wire/types.js';

/**
 * Resolve a gameId to its GameDef. Unknown ids return null so the
 * Worker can reject with a 404 before spawning the DO.
 */
export function gameDefForId(id: string): GameDef | null {
  return GAMES[id as keyof typeof GAMES] ?? null;
}

/**
 * Parse a `bots` query value into a seat count. Anything that isn't an
 * integer 0–3 collapses to the nearest sane value: non-numeric → 0,
 * out-of-range clamps. Shared by the lobby (create-match echoes it into the
 * room URL) and the DO (reads it at boot).
 */
export function parseBotCount(raw: string | null): number {
  if (raw === null || raw === '') return 0;
  const n = Number(raw);
  if (!Number.isInteger(n)) return 0;
  return Math.max(0, Math.min(3, n));
}


/** Hard ceiling on concurrent sockets in one room: 4 seats + a spectator allowance. */
const MAX_CONNECTIONS = 64;
// Inbound frame cap: the shared wire cap (MAX_WIRE_BYTES, imported above).
/** Evict a room whose sockets have been silent this long (cost/leak guard). */
const IDLE_TIMEOUT_MS = 10 * 60 * 1000;
/**
 * Pause before each server-side bot move. Purely pacing: without it every
 * bot reply lands in the same push burst as the human's own move and the
 * table reads as teleporting. Long enough to register as a beat, short
 * enough that three bot turns stay under ~2s.
 */
const BOT_MOVE_DELAY_MS = 650;

/**
 * How long a scored hand stays on the table before the next deal is dealt and
 * pushed (InProcessServer `handSummaryMs`). The browser spends the first
 * ~1.4 s of it holding the final trick on the felt and then shows the hand
 * summary, so this leaves about five seconds to read the scores — long enough
 * for a scoreboard, short enough that a bots-only stretch doesn't drag. Bots
 * never act on a `scoring` state, so the pause costs no extra timers.
 */
const HAND_SUMMARY_MS = 6500;

export class MatchRoom implements DurableObject {
  private server: InProcessServer | null = null;
  private matchKey: string | null = null;
  private def: GameDef | null = null;
  /**
   * Seats reserved for server-side bots, from the room URL's `bots` param
   * (minted by the lobby's create-match, read once at boot). Bots are seated
   * lazily on the first human `join` — not at boot — so the creating human
   * lands at seat 0 and `4 - botCount` seats stay open for further humans.
   */
  private botCount = 0;
  private botFill: BotFillHandle | null = null;
  /**
   * The currently-active socket per playerId. A reconnect (second socket for
   * the same id) supersedes the first; without tracking this, the *first*
   * socket's later `close` would call `server.disconnect(playerId)` and wipe
   * the sink the *second* socket just registered, silently muting the live
   * client. Mirrors the supersede guard in src/server/transport/WsServer.ts.
   */
  private readonly socketsByPlayer = new Map<string, WebSocket>();
  private readonly state: DurableObjectState;
  /** Last time any socket connected or sent a message (ms); drives idle eviction. */
  private lastActivity = 0;

  constructor(
    state: DurableObjectState,
    // env is reserved for future bindings (R2 logs, secrets, etc.)
    _env: unknown,
  ) {
    this.state = state;
  }

  /**
   * Accepts the WebSocket upgrade and wires it to the in-memory
   * InProcessServer. The Worker must pre-validate gameId in the URL
   * query string so we don't spawn a DO for a typo.
   */
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const gameId = url.searchParams.get('gameId') ?? '';
    const matchId = url.searchParams.get('matchId') ?? '';
    const playerId = url.searchParams.get('playerId') ?? '';

    if (!gameId || !matchId || !playerId) {
      return new Response('missing gameId/matchId/playerId query params', {
        status: 400,
      });
    }
    if (gameDefForId(gameId) === null) {
      return new Response('unknown gameId', { status: 404 });
    }
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('expected WebSocket upgrade', { status: 426 });
    }

    // Boot the server lazily on first request. matchKey is sticky for
    // the lifetime of this DO instance; a second request to a
    // different (gameId, matchId) would be a routing bug upstream and
    // we reject it. The first connection's `bots` param fixes the room's
    // bot-fill config — later connections carry the same invite URL, and a
    // divergent hand-crafted value is simply ignored.
    if (this.server === null) {
      this.botCount = parseBotCount(url.searchParams.get('bots'));
      this.bootServer(gameId, matchId);
    } else {
      const expected = `${gameId}:${matchId}`;
      if (this.matchKey !== expected) {
        return new Response(
          `match key mismatch: room is ${this.matchKey}, request asked for ${expected}`,
          { status: 409 },
        );
      }
    }

    // Per-room connection ceiling. Without it, an attacker could attach
    // thousands of spectator sockets (each with a distinct ?playerId=) to one
    // room, amplifying every broadcast into thousands of encode+send calls and
    // holding that many live sockets — a memory/CPU DoS scoped to the room.
    // A reconnect for a playerId already in the map supersedes its old socket
    // (net size change: zero), so it is exempt — otherwise a seated player
    // whose connection half-opened could be locked out of a spectator-full
    // room until the stale socket's close finally fired.
    if (
      this.socketsByPlayer.size >= MAX_CONNECTIONS &&
      !this.socketsByPlayer.has(playerId)
    ) {
      return new Response('room full', { status: 503 });
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    server.accept();
    this.wireSocketToServer(server, playerId);

    return new Response(null, { status: 101, webSocket: client });
  }

  /**
   * Idle sweep. If no socket has connected or sent a message within
   * IDLE_TIMEOUT_MS, close every socket and drop the in-memory server so the
   * runtime can evict this Durable Object — otherwise a room where clients go
   * silent (or a socket that never closes cleanly) stays billed indefinitely.
   */
  async alarm(): Promise<void> {
    const idleFor = Date.now() - this.lastActivity;
    if (idleFor >= IDLE_TIMEOUT_MS) {
      for (const ws of this.socketsByPlayer.values()) {
        try {
          ws.close(1001, 'idle timeout');
        } catch {
          /* already closing/closed */
        }
      }
      this.socketsByPlayer.clear();
      this.botFill?.stop();
      this.botFill = null;
      this.server?.dispose();
      this.server = null;
      this.matchKey = null;
      this.def = null;
      return;
    }
    // Activity since the alarm was armed — re-arm for the remaining window.
    await this.state.storage.setAlarm(Date.now() + (IDLE_TIMEOUT_MS - idleFor));
  }

  /** Record inbound activity (connect / message) for the idle sweep. */
  private markActivity(): void {
    this.lastActivity = Date.now();
  }

  // ─── Internals ───────────────────────────────────────────────────────────

  private bootServer(gameId: string, matchId: string): void {
    const def = gameDefForId(gameId);
    if (def === null) {
      // Caller validated gameId in fetch(), so this should be unreachable.
      throw new Error(`MatchRoom.bootServer: unknown gameId ${gameId}`);
    }
    this.matchKey = `${gameId}:${matchId}`;
    this.def = def;
    // The deal seed must NOT be derivable from the match URL: the shuffle
    // (mulberry32 + dealHand) ships in the open-source client, so a seed
    // hashed from `${gameId}:${matchId}` (as an earlier version did) let any
    // participant recompute all four hands of every deal locally — defeating
    // the "PRNG seed: server-only" row of the STAGE3_PROTOCOL trust model.
    // A fresh random seed per boot also means a room rebooted after idle
    // eviction or a deploy deals new cards instead of replaying deals the
    // players have already seen face-up. (Match state is in-memory only, so
    // a restart is a from-scratch match either way.)
    this.server = new InProcessServer({
      def,
      rng: mulberry32(crypto.getRandomValues(new Uint32Array(1))[0]!),
      handSummaryMs: HAND_SUMMARY_MS,
    });
  }

  private wireSocketToServer(ws: WebSocket, playerId: string): void {
    const server = this.server;
    if (server === null) return;

    // Record activity and (re-)arm the idle sweep. setAlarm overwrites any
    // pending alarm, so we arm on connect; the alarm handler re-arms itself
    // from the in-memory lastActivity (updated cheaply on each message) so a
    // busy match doesn't write storage on every move.
    this.markActivity();
    void this.state.storage.setAlarm(Date.now() + IDLE_TIMEOUT_MS);

    // If a previous socket is still bound to this playerId, evict it so the
    // new socket becomes the sole sink. Its `close` will fire later but the
    // guard below keeps it from disconnecting the superseding socket.
    const previous = this.socketsByPlayer.get(playerId);
    if (previous !== undefined && previous !== ws) {
      try {
        previous.close(4000, 'superseded by reconnect');
      } catch {
        /* already closing/closed */
      }
    }
    this.socketsByPlayer.set(playerId, ws);

    // Sink: server → this WebSocket. The runtime owns ws.send; we just
    // adapt the typed ServerMessage.
    server.connect(playerId, (msg: ServerMessage) => {
      try {
        ws.send(encodeServer(msg));
      } catch (err) {
        // Socket is closing/closed — drop the sink so future sends
        // don't try again. Seat binding stays so rejoin works.
        // Log for observability: Workers' runtime forwards console.error
        // into `wrangler tail`. Includes the kind so a stuck or
        // over-broadcasting server is debuggable.
        console.error('[MatchRoom] ws.send failed', {
          matchKey: this.matchKey,
          playerId,
          kind: msg.kind,
          err: err instanceof Error ? err.message : String(err),
        });
        this.releaseSocket(ws, playerId);
      }
    });

    // Inbound: WebSocket → server.handle.
    ws.addEventListener('message', (event: MessageEvent) => {
      this.markActivity();
      // Reject oversize frames at the transport boundary. Measure UTF-8 BYTES
      // for both branches: a string frame's UTF-16 `.length` UNDER-counts bytes
      // for multi-byte characters, so the old length check let oversized frames
      // through. ArrayBuffer.byteLength is already exact.
      const frameBytes =
        event.data instanceof ArrayBuffer
          ? event.data.byteLength
          : typeof event.data === 'string'
            ? new TextEncoder().encode(event.data).length
            : 0;
      if (frameBytes > MAX_WIRE_BYTES) {
        try {
          ws.close(1009, 'message too big');
        } catch {
          /* already closing/closed */
        }
        return;
      }
      const raw =
        typeof event.data === 'string'
          ? event.data
          : event.data instanceof ArrayBuffer
            ? new TextDecoder().decode(event.data)
            : '';
      if (!raw) return;
      const decoded = decodeClient(raw);
      if (!decoded.ok) {
        console.error('[MatchRoom] decode failed', {
          matchKey: this.matchKey,
          playerId,
          code: decoded.code,
        });
        try {
          ws.close(1003, `decode failed: ${decoded.code}`);
        } catch {
          /* already closed */
        }
        return;
      }
      // Enforce socket identity: this socket connected as `playerId` (from the
      // URL), so it may only act as that id. The reducer keys seat lookup,
      // move authorization, and the seq cursor off the *message body's*
      // playerId — without this guard a connected client could forge
      // `playerId` to play another seat's cards, bid/pass on their behalf, or
      // `leave` their seat. Mirrors WsServer's one-socket-one-identity rule.
      if (decoded.value.playerId !== playerId) {
        console.error('[MatchRoom] playerId mismatch', {
          matchKey: this.matchKey,
          socketPlayer: playerId,
          claimed: decoded.value.playerId,
          kind: decoded.value.kind,
        });
        try {
          ws.close(1008, 'playerId mismatch');
        } catch {
          /* already closing/closed */
        }
        return;
      }
      // Contain a reducer throw to this socket. validateMove already converts an
      // InvalidMoveError into a wire error, but any OTHER engine throw (a
      // scoring / deal invariant during the hand-end transition) would escape
      // the message listener uncaught and surface as an unhandled exception,
      // tearing down the connection/DO instead of a clean per-socket failure.
      try {
        server.handle(decoded.value);
      } catch (err) {
        console.error('[MatchRoom] handle threw', {
          matchKey: this.matchKey,
          playerId,
          kind: decoded.value.kind,
          err: err instanceof Error ? err.message : String(err),
        });
        try {
          ws.close(1011, 'internal error');
        } catch {
          /* already closing/closed */
        }
        return;
      }
      // A human is seated — top the table up with the configured bots so the
      // match can deal without waiting for four real connections.
      if (decoded.value.kind === 'join') this.maybeFillBots();
    });

    // On close: drop the sink but preserve the seat binding so a
    // subsequent rejoin attaches a fresh sink.
    ws.addEventListener('close', () => {
      this.releaseSocket(ws, playerId);
    });

    // On error: treat as close. The runtime will emit close after.
    ws.addEventListener('error', () => {
      this.releaseSocket(ws, playerId);
    });
  }

  /**
   * Seat the configured number of bots, once, after at least one human has
   * taken a seat. Clamped to the free seats so a room created with `bots=2`
   * still leaves a chair for a second human. Bots never fill an empty room:
   * a join that bounced (version mismatch, table full) leaves seatedCount at
   * zero and defers the fill to the next successful join.
   */
  private maybeFillBots(): void {
    const server = this.server;
    if (server === null || this.def === null) return;
    if (this.botFill !== null || this.botCount === 0) return;
    const seated = server.seatedCount();
    if (seated === 0) return;
    const count = Math.min(this.botCount, 4 - seated);
    if (count <= 0) return;
    this.botFill = fillSeatsWithBots(server, {
      def: this.def,
      count,
      seed: crypto.getRandomValues(new Uint32Array(1))[0]!,
      moveDelayMs: BOT_MOVE_DELAY_MS,
      onError: (err, botId) => {
        console.error('[MatchRoom] bot move failed', {
          matchKey: this.matchKey,
          botId,
          err: err instanceof Error ? err.message : String(err),
        });
      },
    });
  }

  /**
   * Release `ws` as the sink for `playerId` — but only if it is still the
   * active socket. A superseded socket closing later must not tear down the
   * reconnecting socket's binding. The seat binding survives either way so a
   * `rejoin` can resume.
   */
  private releaseSocket(ws: WebSocket, playerId: string): void {
    if (this.socketsByPlayer.get(playerId) !== ws) return;
    this.socketsByPlayer.delete(playerId);
    this.server?.disconnect(playerId);
  }
}
