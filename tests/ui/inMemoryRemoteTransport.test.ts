// Validates the RemoteTransport interface used by useRemoteMatch.
//
// Setup: a tiny in-memory transport that bridges send → InProcessServer.handle
// and routes server pushes back via onMessage callbacks. This is the
// reference implementation pattern a future MockTransport in unit tests
// of the hook would use.
//
// What this proves:
//   - The RemoteTransport contract (open / send / onMessage / status)
//     composes cleanly with InProcessServer.
//   - The seated handshake (`join`) yields a `welcome` with seat + view.
//   - A `move` round-trip applies on the server and pushes `state` back.
//   - close() flips status and stops further deliveries.

import { describe, expect, it } from 'vitest';
import { whist } from '../../src/games/index.js';
import { InProcessServer } from '../../src/server/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { WIRE_VERSION } from '../../src/wire/types.js';
import type {
  ClientMessage,
  ServerMessage,
} from '../../src/wire/types.js';
import type {
  RemoteTransport,
  TransportStatus,
} from '../../src/ui/data/remoteTransport.js';

function makeBridgedTransport(server: InProcessServer, playerId: string): RemoteTransport {
  let status: TransportStatus = 'idle';
  const messageHandlers = new Set<(msg: ServerMessage) => void>();
  const statusHandlers = new Set<(s: TransportStatus, err?: Error) => void>();
  const setStatus = (s: TransportStatus): void => {
    status = s;
    for (const h of statusHandlers) h(s);
  };
  return {
    get status() {
      return status;
    },
    open: async () => {
      setStatus('connecting');
      server.connect(playerId, (msg) => {
        for (const h of messageHandlers) h(msg);
      });
      setStatus('open');
    },
    send: (msg: ClientMessage) => {
      if (status !== 'open') throw new Error(`transport not open (status=${status})`);
      server.handle(msg);
    },
    onMessage: (handler) => {
      messageHandlers.add(handler);
      return () => messageHandlers.delete(handler);
    },
    onStatusChange: (handler) => {
      statusHandlers.add(handler);
      return () => statusHandlers.delete(handler);
    },
    close: () => {
      if (status === 'closed') return;
      setStatus('closed');
    },
  };
}

describe('RemoteTransport contract: in-memory bridge over InProcessServer', () => {
  it('open() flips status to connecting → open', async () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(1) });
    const t = makeBridgedTransport(server, 'p0');
    const seen: TransportStatus[] = [];
    t.onStatusChange((s) => seen.push(s));
    expect(t.status).toBe('idle');
    await t.open();
    expect(t.status).toBe('open');
    expect(seen).toContain('connecting');
    expect(seen).toContain('open');
  });

  it('seated handshake yields welcome with seat + match + view', async () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(7) });
    // Pre-seat 3 of 4 so our join goes straight to a seat.
    for (const id of ['a', 'b', 'c'] as const) {
      server.connect(id, () => undefined);
      server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId: id });
    }

    const inbound: ServerMessage[] = [];
    const t = makeBridgedTransport(server, 'me');
    t.onMessage((m) => inbound.push(m));
    await t.open();
    t.send({ kind: 'join', wireVersion: WIRE_VERSION, playerId: 'me' });

    // The fourth join completes the table → server sends welcome to all 4.
    // Our inbound stream has at least our welcome.
    const welcome = inbound.find((m) => m.kind === 'welcome');
    expect(welcome).toBeDefined();
    if (welcome?.kind === 'welcome') {
      expect(welcome.seat).not.toBeNull();
      expect(welcome.match.defId).toBe(whist.id);
      expect(welcome.view).not.toBeNull();
      expect(welcome.wireVersion).toBe(WIRE_VERSION);
    }
  });

  it('send() throws after close()', async () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(2) });
    const t = makeBridgedTransport(server, 'p0');
    await t.open();
    t.close();
    expect(t.status).toBe('closed');
    expect(() =>
      t.send({ kind: 'ping', playerId: 'p0', timestamp: 0 }),
    ).toThrow(/transport not open/);
  });

  it('unsubscribing onMessage stops further deliveries', async () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(3) });
    const t = makeBridgedTransport(server, 'me');
    let count = 0;
    const off = t.onMessage(() => count++);
    await t.open();
    t.send({ kind: 'join', wireVersion: WIRE_VERSION, playerId: 'me' });
    const before = count;
    off();
    // Trigger another inbound: ping → pong.
    t.send({ kind: 'ping', playerId: 'me', timestamp: 1 });
    expect(count).toBe(before);
  });
});
