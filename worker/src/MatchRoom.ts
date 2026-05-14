// MatchRoom — Durable Object that owns one trick-taking match.
//
// Wraps the Stage 3 InProcessServer with the WebSocket Hibernation API so
// the DO can evict from memory between moves without dropping client
// connections. Each WebSocket is tagged with the player's playerId so we
// can route inbound messages back to the right server sink after a wakeup.
//
// State persistence model: in-memory only for v1. The DO is sticky to a
// colo and survives unless evicted; on hibernation, a wakeup re-reads the
// in-memory InProcessServer instance held by `this.server`. If the DO is
// fully evicted (long idle), the match restarts from scratch — acceptable
// for short trick-taking matches (~5 minutes). v2 enhancement: serialize
// match state to DurableObjectStorage on each move so cold-starts resume.
//
// One MatchRoom per (gameId, matchId). The Worker (../index.ts) routes
// /match/:gameId/:matchId/ws → idFromName(`${gameId}:${matchId}`).

import { InProcessServer } from '../../src/server/InProcessServer.js';
import { decodeClient, encodeServer } from '../../src/wire/serialize.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { GAMES } from '../../src/games/index.js';
import type { GameDef } from '../../src/core/types.js';
import type { ServerMessage } from '../../src/wire/types.js';

// Attachment we serialize alongside each accepted WS via
// state.acceptWebSocket(ws, [tag]) — tags are the durable handle so we
// can route inbound messages from the right player.
interface WsAttachment {
  readonly playerId: string;
}

/**
 * Resolve a gameId (sloppySeconds, whist, ohHell, hearts, wizard,
 * diminishingWhist) to its GameDef. Unknown ids return null so the
 * Worker can reject with a 404 before spawning the DO.
 */
export function gameDefForId(id: string): GameDef | null {
  return GAMES[id as keyof typeof GAMES] ?? null;
}

/** Hash a string into a non-negative 32-bit integer (FNV-1a). Used as a
 *  PRNG seed so a given matchId is reproducible. */
function seedFromString(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export class MatchRoom implements DurableObject {
  private server: InProcessServer | null = null;
  private gameDef: GameDef | null = null;
  private matchKey: string | null = null;

  constructor(
    private readonly state: DurableObjectState,
    // env is reserved for future bindings (R2 logs, secrets, etc.)
    _env: unknown,
  ) {
    // Restore in-memory state by re-attaching to existing hibernated WSs.
    // The server reducer is per-DO-instance — we have to rebuild it here
    // and wire each surviving socket as a sink.
    void this.state.blockConcurrencyWhile(async () => {
      // We don't have gameId/matchId yet — they're derived from the first
      // request's URL. A wakeup with surviving WSs won't have a server
      // until then, so message handlers below build it lazily.
      const stored = (await this.state.storage.get<{ gameId: string; matchId: string }>(
        '__init',
      )) as { gameId: string; matchId: string } | undefined;
      if (stored !== undefined) {
        this.bootServer(stored.gameId, stored.matchId);
      }
    });
  }

  /**
   * fetch() handles both the initial WebSocket upgrade and any HTTP
   * sidecars (none today). The Worker passes URL params via headers
   * because Workers' fetch handler is the entry point.
   */
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const gameId = url.searchParams.get('gameId') ?? '';
    const matchId = url.searchParams.get('matchId') ?? '';
    const playerId = url.searchParams.get('playerId') ?? '';

    if (!gameId || !matchId || !playerId) {
      return new Response('missing gameId/matchId/playerId query params', { status: 400 });
    }
    if (gameDefForId(gameId) === null) {
      return new Response(`unknown gameId: ${gameId}`, { status: 404 });
    }

    // Boot the server lazily on first request. Persist gameId+matchId so
    // a hibernated DO can restore on wakeup.
    if (this.server === null) {
      this.bootServer(gameId, matchId);
      await this.state.storage.put('__init', { gameId, matchId });
    }

    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('expected WebSocket upgrade', { status: 426 });
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    // Hibernation API: tag the socket with playerId so a cold-start can
    // route inbound messages without holding refs in memory.
    const attachment: WsAttachment = { playerId };
    server.serializeAttachment(attachment);
    this.state.acceptWebSocket(server, [playerId]);

    // Connect this player to the server with a sink that writes to this
    // socket. Sink is closure-captured but the DO instance owns it.
    this.connectPlayer(playerId, server);

    return new Response(null, { status: 101, webSocket: client });
  }

  // ─── WebSocket Hibernation API ───────────────────────────────────────────

  webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): void {
    const data = typeof raw === 'string' ? raw : new TextDecoder().decode(raw);
    const decoded = decodeClient(data);
    if (!decoded.ok) {
      // Malformed input — close the socket cleanly with the protocol
      // error. We don't need to surface a wire error message because the
      // payload is untrusted.
      try {
        ws.close(1003, `decode failed: ${decoded.code}`);
      } catch {
        /* already closed */
      }
      return;
    }

    // After hibernation, this.server may be null until the next request
    // boots it. Walk the surviving WSs to discover gameId via storage.
    if (this.server === null) {
      const restored = this.tryRestoreFromStorage();
      if (!restored) {
        try {
          ws.close(1011, 'server not initialized');
        } catch {
          /* already closed */
        }
        return;
      }
    }

    // Re-establish the per-player sink if it isn't currently hooked up
    // (after wakeup, the server has no sinks because they were closures).
    const att = ws.deserializeAttachment() as WsAttachment | null;
    if (att !== null) this.connectPlayer(att.playerId, ws);

    this.server!.handle(decoded.value);
  }

  webSocketClose(ws: WebSocket, _code: number, _reason: string, _wasClean: boolean): void {
    const att = ws.deserializeAttachment() as WsAttachment | null;
    if (att !== null && this.server !== null) {
      // Drop the sink but preserve the seat binding so a rejoin works.
      this.server.disconnect(att.playerId);
    }
  }

  webSocketError(ws: WebSocket, _err: unknown): void {
    this.webSocketClose(ws, 1011, 'transport error', false);
  }

  // ─── Internals ───────────────────────────────────────────────────────────

  private bootServer(gameId: string, matchId: string): void {
    const def = gameDefForId(gameId);
    if (def === null) {
      throw new Error(`MatchRoom.bootServer: unknown gameId ${gameId}`);
    }
    this.gameDef = def;
    this.matchKey = `${gameId}:${matchId}`;
    this.server = new InProcessServer({
      def,
      rng: mulberry32(seedFromString(this.matchKey)),
    });
  }

  private tryRestoreFromStorage(): boolean {
    // Synchronous best-effort: storage.get is async; we can't await
    // here without making this method async (and Hibernation handlers
    // can be async). Make it async-friendly via a sync-cached value.
    // For v1, return false — the caller's WS gets closed and they
    // should reopen via the routing Worker, which re-establishes the
    // server through fetch().
    return false;
  }

  private connectPlayer(playerId: string, ws: WebSocket): void {
    if (this.server === null) return;
    this.server.connect(playerId, (msg: ServerMessage) => {
      try {
        ws.send(encodeServer(msg));
      } catch {
        // Socket is closed/closing — disconnect to free the sink.
        this.server?.disconnect(playerId);
      }
    });
  }
}
