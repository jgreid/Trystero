// WebSocket transport integration tests.
//
// Exercises the actual `ws` Node implementation: TCP socket, frame
// boundaries, JSON encode/decode round-trip, socket-drop → server.disconnect
// → rejoin. We start on port 0 so each test grabs a free port.

import { afterEach, describe, expect, it } from 'vitest';
import { whist } from '../../src/games/index.js';
import { tacticianBot } from '../../src/bots/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { WsClient, WsServer } from '../../src/server/index.js';
import { WIRE_VERSION } from '../../src/wire/index.js';
import { decodeServer, encodeClient } from '../../src/wire/serialize.js';
import type { ServerMessage } from '../../src/wire/types.js';
import { Buffer } from 'node:buffer';
import WebSocket from 'ws';

type CleanupTask = () => Promise<void> | void;
const cleanups: CleanupTask[] = [];

afterEach(async () => {
  // LIFO — close clients before servers.
  while (cleanups.length > 0) {
    const fn = cleanups.pop()!;
    try {
      await fn();
    } catch {
      /* ignore */
    }
  }
});

async function startServer(seed = 1, targetScore = 5): Promise<{ url: string; server: WsServer }> {
  const server = new WsServer({
    def: whist,
    rng: mulberry32(seed),
    targetScore,
    port: 0,
    host: '127.0.0.1',
  });
  const { port, host } = await server.listening();
  cleanups.push(() => server.close());
  return { url: `ws://${host}:${port}`, server };
}

const closeSock = (sock: WebSocket): Promise<void> => new Promise<void>((r) => {
  if (sock.readyState === WebSocket.CLOSED) {
    r();
    return;
  }
  sock.once('close', () => r());
  sock.close();
});

describe('WsServer: four tactician bots play a full match over WS', () => {
  it('reaches matchOver and returns winners', async () => {
    const { url, server } = await startServer(13);
    const playerIds = ['Alice', 'Bob', 'Carla', 'Dieter'];
    const clients = playerIds.map(
      (playerId) =>
        new WsClient({ url, playerId, def: whist, bot: tacticianBot }),
    );
    for (const c of clients) cleanups.push(() => c.close());
    await Promise.all(clients.map((c) => c.open()));
    for (const c of clients) c.join();

    const timeout = new Promise<void>((_, reject) =>
      setTimeout(() => reject(new Error('match did not conclude')), 30_000),
    );
    await Promise.race([
      Promise.all(clients.map((c) => c.done$())),
      timeout,
    ]);
    expect(server.inner().isOver()).toBe(true);
    expect(server.inner().getMatch().winners).not.toBeNull();
  }, 45_000);
});

describe('WsServer: rejoin after socket drop', () => {
  it('seat survives a socket drop and resumes via rejoin', async () => {
    const { url, server } = await startServer(2);

    const inboxes = new Map<string, ServerMessage[]>();
    const playerIds = ['A', 'B', 'C', 'D'];
    const messageLoggers = playerIds.map((id): (msg: ServerMessage) => void => {
      const inbox: ServerMessage[] = [];
      inboxes.set(id, inbox);
      return (msg) => {
        inbox.push(msg);
      };
    });

    const clients = playerIds.map(
      (playerId, i) =>
        new WsClient({
          url,
          playerId,
          def: whist,
          bot: tacticianBot,
          onMessage: messageLoggers[i]!,
        }),
    );
    for (const c of clients) cleanups.push(() => c.close());
    await Promise.all(clients.map((c) => c.open()));
    for (const c of clients) c.join();

    // Wait a tick for handshake + initial state push to land.
    await new Promise<void>((r) => setTimeout(r, 50));

    expect(server.inner().isReady()).toBe(true);

    // Drop B's socket. The seat binding survives.
    clients[1]!.close();
    await new Promise<void>((r) => setTimeout(r, 50));

    // Reconnect by REUSING B's original WsClient instance: open a fresh socket
    // on it and `rejoin`. Reuse preserves the bot driver (this.bot) and its
    // per-client seq cursor, so B resumes acting. A brand-new WsClient would
    // start seq at 0 and be rejected as out-of-order (see WsClient header).
    await clients[1]!.open();
    clients[1]!.rejoin();
    await new Promise<void>((r) => setTimeout(r, 50));

    const welcomeOnRejoin = inboxes.get('B')!
      .filter((m): m is Extract<ServerMessage, { kind: 'welcome' }> => m.kind === 'welcome')
      .at(-1);
    expect(welcomeOnRejoin).toBeDefined();
    expect(welcomeOnRejoin?.resumed).toBe(true);
    expect(welcomeOnRejoin?.seat).toBe(1);

    // Regression guard: the reconnected bot must actually resume play. With B
    // inert (the pre-fix behaviour), the match could never reach a winner —
    // so requiring it to conclude pins the resume path.
    const concluded = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error('match did not conclude after rejoin — bot did not resume')),
        10_000,
      );
      void Promise.all(clients.map((c) => c.done$())).then(() => {
        clearTimeout(timer);
        resolve();
      });
    });
    await concluded;
    expect(server.inner().isOver()).toBe(true);
  }, 20_000);
});

describe('WsServer: supersede race', () => {
  it('a second open socket for the same playerId does NOT wipe the new sink when the old socket closes', async () => {
    // Regression: the close handler used to call server.disconnect(playerId)
    // unconditionally. That call fires AFTER the supersede branch in
    // dispatch has already registered the new socket's sink — so the old
    // socket's close handler would silently wipe the new sink and any
    // subsequent server-to-client message (broadcast, ping reply, etc.)
    // would be lost.
    //
    // Why we use a partial seating + ping rather than four bots: with the
    // match in progress, bot WsClients drive it to conclusion in
    // milliseconds and we'd race against `matchOver`. Holding just one
    // seat keeps the match in "match-not-started" with a stable server,
    // so we can isolate the supersede + close-handler interaction.
    const { url } = await startServer(101);

    // Raw socket #1 joins as playerId 'A'. We don't fill all four seats —
    // the match stays unstarted, no state pushes happen on their own.
    const sockA1 = new WebSocket(url);
    cleanups.push(() => closeSock(sockA1));
    await new Promise<void>((r) => sockA1.once('open', () => r()));
    sockA1.send(encodeClient({
      kind: 'join',
      wireVersion: WIRE_VERSION,
      playerId: 'A',
    }));
    await new Promise<void>((r) => setTimeout(r, 50));

    // Raw socket #2 arrives as playerId 'A' WITHOUT sockA1 closing first.
    // dispatch's supersede branch should: (a) close sockA1 with 4000,
    // (b) register a NEW sink under 'A', (c) handle the rejoin. The bug
    // was that sockA1's eventual close handler would then wipe the sink
    // registered in step (b).
    const sockA2 = new WebSocket(url);
    cleanups.push(() => closeSock(sockA2));
    const onA2: ServerMessage[] = [];
    sockA2.on('message', (data) => {
      const dec = decodeServer(data.toString('utf-8'));
      if (dec.ok) onA2.push(dec.value);
    });
    await new Promise<void>((r) => sockA2.once('open', () => r()));
    sockA2.send(encodeClient({
      kind: 'rejoin',
      wireVersion: WIRE_VERSION,
      playerId: 'A',
      lastStateVersion: 0,
    }));

    // Wait long enough for sockA1's superseded-close event to fire on the
    // server side. 200ms is generous for a localhost loopback.
    await new Promise<void>((r) => setTimeout(r, 200));

    // Now fire a ping. The server's reply has to find the sink we just
    // registered for 'A' — if the close handler wiped it, no pong comes
    // back and the assertion fails.
    sockA2.send(encodeClient({
      kind: 'ping',
      playerId: 'A',
      timestamp: 12345,
    }));
    await new Promise<void>((r) => setTimeout(r, 100));

    expect(onA2.some((m) => m.kind === 'welcome' && m.resumed)).toBe(true);
    expect(onA2.some((m) => m.kind === 'pong')).toBe(true);
  }, 10_000);
});

describe('WsServer: bad input handling', () => {
  it('drops binary frames without crashing', async () => {
    const { url } = await startServer(3);
    const sock = new WebSocket(url);
    cleanups.push(() => closeSock(sock));
    await new Promise<void>((r) => sock.once('open', () => r()));

    let closedWithCode: number | null = null;
    sock.once('close', (code) => { closedWithCode = code; });
    sock.send(Buffer.from([0xde, 0xad, 0xbe, 0xef]));
    await new Promise<void>((r) => setTimeout(r, 100));
    expect(closedWithCode).toBe(1003);
  }, 5_000);

  it('replies wire-version-mismatch on bad handshake', async () => {
    const { url } = await startServer(4);
    const sock = new WebSocket(url);
    cleanups.push(() => closeSock(sock));
    await new Promise<void>((r) => sock.once('open', () => r()));

    const received: string[] = [];
    sock.on('message', (data) => received.push(data.toString('utf-8')));
    sock.send(encodeClient({
      kind: 'join',
      wireVersion: 999 as unknown as typeof WIRE_VERSION,
      playerId: 'p1',
    }));
    await new Promise<void>((r) => setTimeout(r, 100));
    expect(received.some((m) => m.includes('wire-version-mismatch'))).toBe(true);
  }, 5_000);

  it('drops malformed JSON silently (no reply, no crash)', async () => {
    const { url } = await startServer(5);
    const sock = new WebSocket(url);
    cleanups.push(() => closeSock(sock));
    await new Promise<void>((r) => sock.once('open', () => r()));
    sock.send('not json');
    sock.send('{"kind":42}');
    await new Promise<void>((r) => setTimeout(r, 100));
    expect(sock.readyState).toBe(WebSocket.OPEN);
  }, 5_000);

  it('re-join on the same socket after a leave re-registers the sink (no zombie seat)', async () => {
    const { url } = await startServer(7);
    const sock = new WebSocket(url);
    cleanups.push(() => closeSock(sock));
    await new Promise<void>((r) => sock.once('open', () => r()));

    const received: ServerMessage[] = [];
    sock.on('message', (data) => {
      try {
        received.push(JSON.parse(data.toString('utf-8')) as ServerMessage);
      } catch {
        /* ignore */
      }
    });

    sock.send(encodeClient({ kind: 'join', wireVersion: WIRE_VERSION, playerId: 'p0' }));
    await new Promise<void>((r) => setTimeout(r, 50));
    sock.send(encodeClient({ kind: 'leave', playerId: 'p0' }));
    await new Promise<void>((r) => setTimeout(r, 50));

    received.length = 0; // discard the first welcome
    sock.send(encodeClient({ kind: 'join', wireVersion: WIRE_VERSION, playerId: 'p0' }));
    await new Promise<void>((r) => setTimeout(r, 100));

    // Before the fix, `leave` dropped the sink and the re-join's welcome (plus
    // all later state) was silently discarded — a seated-but-unreachable zombie.
    expect(received.some((m) => m.kind === 'welcome')).toBe(true);
  }, 5_000);

  it('rejects playerId switching on a single socket', async () => {
    const { url } = await startServer(6);
    const sock = new WebSocket(url);
    cleanups.push(() => closeSock(sock));
    await new Promise<void>((r) => sock.once('open', () => r()));

    const received: ServerMessage[] = [];
    sock.on('message', (data) => {
      try {
        received.push(JSON.parse(data.toString('utf-8')) as ServerMessage);
      } catch {
        /* ignore */
      }
    });
    sock.send(encodeClient({
      kind: 'join',
      wireVersion: WIRE_VERSION,
      playerId: 'real',
    }));
    sock.send(encodeClient({
      kind: 'ping',
      playerId: 'imposter',
      timestamp: 1,
    }));
    await new Promise<void>((r) => setTimeout(r, 100));
    expect(received.some((m) => m.kind === 'error' && m.code === 'unknown-player')).toBe(true);
  }, 5_000);
});

describe('WsServer: spectator via WS', () => {
  it('receives state pushes with spectator-projected view', async () => {
    const { url } = await startServer(7);
    const playerIds = ['A', 'B', 'C', 'D'];
    const clients = playerIds.map(
      (playerId) =>
        new WsClient({ url, playerId, def: whist, bot: tacticianBot }),
    );
    for (const c of clients) cleanups.push(() => c.close());

    const spectatorMessages: ServerMessage[] = [];
    const spectator = new WsClient({
      url,
      playerId: 'Oedipa',
      def: whist,
      onMessage: (msg) => spectatorMessages.push(msg),
    });
    cleanups.push(() => spectator.close());

    await spectator.open();
    spectator.spectate();
    await Promise.all(clients.map((c) => c.open()));
    for (const c of clients) c.join();

    const timeout = new Promise<void>((_, reject) =>
      setTimeout(() => reject(new Error('match did not conclude')), 30_000),
    );
    await Promise.race([
      Promise.all(clients.map((c) => c.done$())),
      timeout,
    ]);

    const stateMessages = spectatorMessages.filter(
      (m): m is Extract<ServerMessage, { kind: 'state' }> => m.kind === 'state',
    );
    expect(stateMessages.length).toBeGreaterThan(0);
    // Presence-only pushes (seats filling, a socket dropping) carry no view;
    // every push that does carry one is spectator-projected.
    expect(stateMessages.some((m) => m.view !== null)).toBe(true);
    for (const msg of stateMessages) {
      if (msg.view === null) continue;
      expect(msg.view.kind).toBe('spectator');
    }
  }, 45_000);
});

describe('WsServer: bind failure', () => {
  it('listening() rejects on EADDRINUSE instead of crashing the process or hanging', async () => {
    // Regression: with no 'error' listener on the WebSocketServer, a bind
    // failure was an unhandled EventEmitter 'error' (process crash), and
    // listening() awaited a 'listening' event that never fires (deadlock).
    const first = new WsServer({ def: whist, rng: mulberry32(1) });
    cleanups.push(() => first.close());
    const { port } = await first.listening();

    const second = new WsServer({ def: whist, rng: mulberry32(2), port });
    // close() on a never-listening server can itself error; swallow it.
    cleanups.push(() => second.close().catch(() => undefined));
    await expect(second.listening()).rejects.toThrow(/EADDRINUSE|address/i);
  });
});
