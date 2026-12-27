// Multi-room WebSocket server for the Playwright remote-mode spec.
//
// Mirrors the reference Cloudflare deployment's contract on a plain Node
// socket so the browser UI can be driven end-to-end without wrangler:
//
//   ws://127.0.0.1:8788/match/:gameId/:roomId/ws?playerId=<id>
//
// Each roomId is an isolated InProcessServer (a fresh room per test attempt,
// so retries never collide with a stale seat binding), pre-filled with a
// server-side Tactician bot in every seat but one (three; two at a game for
// three) so the first browser to join deals immediately.
// The playerId comes from the URL, exactly as the Worker requires — the
// browser transport appends it (`withPlayerId`) — and a socket may only act
// as that id. A short hand-summary pause is configured so the spec can see
// the `scoring` beat without waiting on the Worker's 6.5 s, and the seat
// steward's grace is short (E2E_AWAY_GRACE_MS, default 8 s) so a spec can
// watch a stand-in take an away seat.
//
// `POST /__restart?game=:gameId&room=:roomId` stands in for a Worker restart
// (a deploy, an eviction): the room's snapshot goes through JSON as it would
// through Durable Object storage, every socket is closed 1012, and the room
// is rebuilt from the snapshot — the bots resume under their ids and every
// human's grace re-arms, exactly as MatchRoom.restoreRoom does. F1's e2e
// spec drives a browser through it mid-hand.
//
// `POST /__mute?game=:gameId&room=:roomId` makes every socket of the room go
// silent without closing it — no keepalive answer, no pushes, no reads — the
// way a phone's connection dies when it sleeps through the server's close
// frame (V3_RELEASE_READINESS R2). The browser must notice by itself
// (KEEPALIVE_TIMEOUT_MS) and reconnect on a fresh socket; the muted one is
// superseded then. Muting is per socket, so the reconnect is not muted.
//
// Not a production server: no heartbeat, no backpressure, no origin checks.
// Those live in src/server/transport/WsServer.ts and worker/src/.
//
// Run: `npx tsx bin/e2e-room-server.ts` (port 8788; E2E_ROOM_PORT overrides).

import { createServer } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  InProcessServer,
  attachSeatSteward,
  fillSeatsWithBots,
  type BotFillHandle,
  type SeatStewardHandle,
} from '../src/server/index.js';
import { gameById } from '../src/games/index.js';
import { atSeats, playingSeats, type GameDef } from '../src/core/types.js';
import { decodeHouseRules } from '../src/core/houseRulesText.js';
import { mulberry32 } from '../src/modules/prng.js';
import { decodeClient, encodeServer, KEEPALIVE_REQUEST, KEEPALIVE_RESPONSE } from '../src/wire/serialize.js';

const PORT = Number(process.env['E2E_ROOM_PORT'] ?? 8788);
const HAND_SUMMARY_MS = 1500;
const AWAY_GRACE_MS = Number(process.env['E2E_AWAY_GRACE_MS'] ?? 8000);

interface Room {
  /** The game at this room's table size. */
  readonly def: GameDef;
  readonly server: InProcessServer;
  readonly bots: BotFillHandle;
  readonly steward: SeatStewardHandle;
  /** Active socket per playerId, so a stale socket's late close can't drop a reconnect's sink. */
  readonly sockets: Map<string, WebSocket>;
  /** Sockets `/__mute` silenced: nothing in, nothing out, until they are superseded or closed. */
  readonly muted: Set<WebSocket>;
}

const rooms = new Map<string, Room>();
const ROUTE = /^\/match\/([a-zA-Z0-9_-]+)\/([a-zA-Z0-9_-]+)\/ws$/;

function roomFor(gameId: string, roomId: string, seedParam: string | null = null, botsParam: string | null = null, seatsParam: string | null = null, rulesParam: string | null = null): Room | null {
  const key = `${gameId}:${roomId}`;
  const existing = rooms.get(key);
  if (existing) return existing;
  const base = gameById(gameId);
  if (!base) return null;
  // `?seats=N` (3 to 6) on the first connection: the game at a table of that size, where it has one.
  const def = atSeats(base, seatsParam !== null && /^[3-6]$/.test(seatsParam) ? Number(seatsParam) : undefined);
  // `?seed=N` on the first connection fixes the deal and the bots' play, so
  // a spec can choose the table it needs (a Bridge deal where the browser is
  // the dummy, e2e/remote.spec.ts); an unseeded room is a fresh one.
  const seed = seedParam !== null && /^\d{1,10}$/.test(seedParam) ? Number(seedParam) >>> 0 : (Date.now() ^ rooms.size) >>> 0;
  // `?bots=N` (0 to 5) on the first connection makes it a table for friends,
  // as the Worker's rooms are: N bots, chairs that can be changed before the
  // deal, a first hand that waits for `start` when two people share the
  // table, and "deal now" seating a bot in each open chair (wire v14).
  const friends = botsParam !== null && /^[0-5]$/.test(botsParam);
  const late: BotFillHandle[] = [];
  const server: InProcessServer = new InProcessServer({
    def,
    rng: mulberry32(seed),
    handSummaryMs: HAND_SUMMARY_MS,
    // `?rules=a,b` on the first connection: the table's house rules, as the Worker's rooms read them.
    ...(decodeHouseRules(def, rulesParam) !== undefined ? { houseRules: decodeHouseRules(def, rulesParam)! } : {}),
    ...(friends
      ? {
          seating: true,
          onStartRequested: (free: number) => {
            late.push(fillSeatsWithBots(server, { def, count: free, seed: seed ^ 0x51ed270b }));
          },
        }
      : {}),
  });
  const bots = fillSeatsWithBots(server, { def, count: friends ? Number(botsParam) : playingSeats(def).length - 1, seed: seed ^ 0x9e3779b9 });
  const steward = attachSeatSteward(server, { def, awayGraceMs: AWAY_GRACE_MS, seed: seed ^ 0x5eed });
  const room = { def, server, bots, steward, sockets: new Map<string, WebSocket>(), muted: new Set<WebSocket>() };
  rooms.set(key, room);
  return room;
}

/** Simulate a restart of one room (see the header). False when there is no such room. */
function restartRoom(gameId: string, roomId: string): boolean {
  const key = `${gameId}:${roomId}`;
  const old = rooms.get(key);
  if (!old) return false;
  const def = old.def;
  const snapshot = JSON.parse(JSON.stringify(old.server.snapshot())) as ReturnType<InProcessServer['snapshot']>;
  const botIds = old.bots.botIds;
  // What MatchRoom's record carries besides the snapshot: the seats whose
  // grace had run out are taken over again at once after the restart.
  const expired = old.steward.expiredAway();
  // Forget the room first, so the sockets' closes release nothing live.
  rooms.delete(key);
  old.bots.stop();
  old.steward.stop();
  old.server.dispose();
  for (const ws of old.sockets.values()) ws.close(1012, 'service restart');
  const seed = (Date.now() ^ 0x7e57) >>> 0;
  const server = InProcessServer.restore({ def, rng: mulberry32(seed), handSummaryMs: HAND_SUMMARY_MS }, snapshot);
  const bots = fillSeatsWithBots(server, { def, count: botIds.length, seed, resume: botIds });
  const steward = attachSeatSteward(server, { def, awayGraceMs: AWAY_GRACE_MS, seed: seed ^ 0x5eed });
  steward.armAllAway(expired);
  rooms.set(key, { def, server, bots, steward, sockets: new Map<string, WebSocket>(), muted: new Set<WebSocket>() });
  return true;
}

/** Silence every current socket of a room (see the header). False when there is no such room. */
function muteRoom(gameId: string, roomId: string): boolean {
  const room = rooms.get(`${gameId}:${roomId}`);
  if (!room) return false;
  for (const ws of room.sockets.values()) room.muted.add(ws);
  return true;
}

const http = createServer((req, res) => {
  if (req.url === '/healthz') {
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end('ok');
    return;
  }
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  if (req.method === 'POST' && url.pathname === '/__restart') {
    const ok = restartRoom(url.searchParams.get('game') ?? '', url.searchParams.get('room') ?? '');
    res.writeHead(ok ? 204 : 404);
    res.end();
    return;
  }
  if (req.method === 'POST' && url.pathname === '/__mute') {
    const ok = muteRoom(url.searchParams.get('game') ?? '', url.searchParams.get('room') ?? '');
    res.writeHead(ok ? 204 : 404);
    res.end();
    return;
  }
  res.writeHead(404);
  res.end();
});

const wss = new WebSocketServer({ noServer: true });

http.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  const match = ROUTE.exec(url.pathname);
  const playerId = url.searchParams.get('playerId') ?? '';
  if (match === null || playerId === '') {
    socket.destroy();
    return;
  }
  const room = roomFor(match[1]!, match[2]!, url.searchParams.get('seed'), url.searchParams.get('bots'), url.searchParams.get('seats'), url.searchParams.get('rules'));
  if (room === null) {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws: WebSocket) => {
    const { server, sockets, steward, muted } = room;
    // Same supersede rule as MatchRoom / WsServer: a reconnect for a playerId
    // replaces the previous socket, and only the socket that is still the
    // active one may release the sink when it closes.
    const release = (): void => {
      if (sockets.get(playerId) !== ws) return;
      sockets.delete(playerId);
      server.disconnect(playerId);
      steward.noteDisconnect(playerId);
    };
    // Make this socket the sink — at connect, and again on an identifying
    // message after a `leave` on this socket gave the sink up (K8).
    const attach = (): void => {
      const previous = sockets.get(playerId);
      if (previous !== undefined && previous !== ws) previous.close(4000, 'superseded by reconnect');
      sockets.set(playerId, ws);
      steward.noteReconnect(playerId);
      server.connect(playerId, (msg) => {
        if (muted.has(ws)) return; // a dead connection delivers nothing
        try {
          ws.send(encodeServer(msg));
        } catch {
          release();
        }
      });
    };
    attach();
    ws.on('message', (data, isBinary) => {
      if (isBinary) return;
      if (muted.has(ws)) return; // nor does it hear anything
      const raw = data.toString('utf-8');
      // The constant transport keepalive, answered as the Worker's runtime does.
      if (raw === KEEPALIVE_REQUEST) {
        ws.send(KEEPALIVE_RESPONSE);
        return;
      }
      const decoded = decodeClient(raw);
      if (!decoded.ok) return;
      if (decoded.value.playerId !== playerId) {
        ws.close(1008, 'playerId mismatch');
        return;
      }
      const kind = decoded.value.kind;
      if ((kind === 'join' || kind === 'rejoin' || kind === 'spectate') && sockets.get(playerId) !== ws) {
        attach();
      }
      try {
        server.handle(decoded.value);
      } catch (err) {
        console.error('[e2e-room] handle threw', err);
        ws.close(1011, 'internal error');
        return;
      }
      // A `leave` gave the id up (mid-match a stand-in owns it now): this
      // socket's close must not disconnect that sink.
      if (kind === 'leave' && sockets.get(playerId) === ws) sockets.delete(playerId);
    });
    ws.on('close', () => {
      muted.delete(ws);
      release();
    });
  });
});

http.listen(PORT, '127.0.0.1', () => {
  console.log(`e2e room server listening on http://127.0.0.1:${PORT} (ws at /match/:gameId/:roomId/ws)`);
});
