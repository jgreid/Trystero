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
import { encodeClient } from '../../src/wire/serialize.js';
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

    // Open a fresh socket as B and `rejoin`. The new welcome should carry
    // resumed: true and the current stateVersion.
    const reB = new WsClient({
      url,
      playerId: 'B',
      def: whist,
      bot: tacticianBot,
      onMessage: messageLoggers[1]!,
    });
    cleanups.push(() => reB.close());
    await reB.open();
    reB.rejoin();
    await new Promise<void>((r) => setTimeout(r, 50));

    const welcomeOnRejoin = inboxes.get('B')!
      .filter((m): m is Extract<ServerMessage, { kind: 'welcome' }> => m.kind === 'welcome')
      .at(-1);
    expect(welcomeOnRejoin).toBeDefined();
    expect(welcomeOnRejoin?.resumed).toBe(true);
    expect(welcomeOnRejoin?.seat).toBe(1);
  }, 15_000);
});

describe('WsServer: bad input handling', () => {
  const closeSock = (sock: WebSocket): Promise<void> => new Promise<void>((r) => {
    if (sock.readyState === WebSocket.CLOSED) {
      r();
      return;
    }
    sock.once('close', () => r());
    sock.close();
  });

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
    for (const msg of stateMessages) {
      expect(msg.view?.kind).toBe('spectator');
    }
  }, 45_000);
});
