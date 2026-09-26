// Multi-room WebSocket server for the Playwright remote-mode spec.
//
// Mirrors the reference Cloudflare deployment's contract on a plain Node
// socket so the browser UI can be driven end-to-end without wrangler:
//
//   ws://127.0.0.1:8788/match/:gameId/:roomId/ws?playerId=<id>
//
// Each roomId is an isolated InProcessServer (a fresh room per test attempt,
// so retries never collide with a stale seat binding), pre-filled with three
// server-side Tactician bots so the first browser to join deals immediately.
// The playerId comes from the URL, exactly as the Worker requires — the
// browser transport appends it (`withPlayerId`) — and a socket may only act
// as that id. A short hand-summary pause is configured so the spec can see
// the `scoring` beat without waiting on the Worker's 6.5 s, and the seat
// steward's grace is short (E2E_AWAY_GRACE_MS, default 8 s) so a spec can
// watch a stand-in take an away seat.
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
import { GAMES } from '../src/games/index.js';
import { mulberry32 } from '../src/modules/prng.js';
import { decodeClient, encodeServer, KEEPALIVE_REQUEST, KEEPALIVE_RESPONSE } from '../src/wire/serialize.js';

const PORT = Number(process.env['E2E_ROOM_PORT'] ?? 8788);
const HAND_SUMMARY_MS = 1500;
const BOT_SEATS = 3;
const AWAY_GRACE_MS = Number(process.env['E2E_AWAY_GRACE_MS'] ?? 8000);

interface Room {
  readonly server: InProcessServer;
  readonly bots: BotFillHandle;
  readonly steward: SeatStewardHandle;
  /** Active socket per playerId, so a stale socket's late close can't drop a reconnect's sink. */
  readonly sockets: Map<string, WebSocket>;
}

const rooms = new Map<string, Room>();
const ROUTE = /^\/match\/([a-zA-Z0-9_-]+)\/([a-zA-Z0-9_-]+)\/ws$/;

function roomFor(gameId: string, roomId: string): Room | null {
  const key = `${gameId}:${roomId}`;
  const existing = rooms.get(key);
  if (existing) return existing;
  const def = GAMES[gameId as keyof typeof GAMES];
  if (!def) return null;
  const seed = (Date.now() ^ rooms.size) >>> 0;
  const server = new InProcessServer({
    def,
    rng: mulberry32(seed),
    handSummaryMs: HAND_SUMMARY_MS,
  });
  const bots = fillSeatsWithBots(server, { def, count: BOT_SEATS, seed: seed ^ 0x9e3779b9 });
  const steward = attachSeatSteward(server, { def, awayGraceMs: AWAY_GRACE_MS, seed: seed ^ 0x5eed });
  const room = { server, bots, steward, sockets: new Map<string, WebSocket>() };
  rooms.set(key, room);
  return room;
}

const http = createServer((req, res) => {
  if (req.url === '/healthz') {
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end('ok');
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
  const room = roomFor(match[1]!, match[2]!);
  if (room === null) {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws: WebSocket) => {
    const { server, sockets, steward } = room;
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
    ws.on('close', release);
  });
});

http.listen(PORT, '127.0.0.1', () => {
  console.log(`e2e room server listening on http://127.0.0.1:${PORT} (ws at /match/:gameId/:roomId/ws)`);
});
