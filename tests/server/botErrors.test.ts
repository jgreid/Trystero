// A bot's bug costs a move, never the table (V3_RELEASE_READINESS R8).
//
// Three nets, innermost first:
//   - `LocalClient`: a strategy that throws while deciding is reported and the
//     phase's guaranteed-legal fallback is played, so the seat never goes
//     silent (a seat that never moves stalls the other three for good).
//   - `pacedBotClient`: a throw out of the client's `receive` (anything past
//     the strategy) is reported through `onError` and never reaches the
//     server's broadcast loop.
//   - `InProcessServer`: a sink that throws mid-broadcast does not cut the
//     push short for the sinks after it; the error goes to `onSinkError`, or
//     is rethrown once every sink has been served.

import { describe, expect, it, vi } from 'vitest';
import { whist } from '../../src/games/index.js';
import { InProcessServer, LocalClient, pacedBotClient } from '../../src/server/index.js';
import { tacticianBot } from '../../src/bots/index.js';
import type { BotStrategy } from '../../src/bots/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { WIRE_VERSION } from '../../src/wire/types.js';
import type { ClientMessage, ServerMessage } from '../../src/wire/types.js';

/** The Tactician, except that its `n`th card decision throws. */
function throwingOn(n: number): BotStrategy {
  let calls = 0;
  return {
    ...tacticianBot,
    id: 'throwing',
    chooseCard: (ctx) => {
      calls += 1;
      if (calls === n) throw new Error(`bot bug on decision ${n}`);
      return tacticianBot.chooseCard(ctx);
    },
  };
}

describe('LocalClient: a throwing strategy plays the fallback move', () => {
  it('reports the error, sends a legal move, and the hand plays out', () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(5), targetScore: 1 });
    const errors: string[] = [];
    const moves: ClientMessage[] = [];
    const clients: LocalClient[] = [];
    for (let i = 0; i < 4; i++) {
      const playerId = `p${i}`;
      const client = new LocalClient({
        playerId,
        bot: i === 0 ? throwingOn(3) : tacticianBot,
        def: whist,
        rng: mulberry32(10 + i),
        send: (msg) => {
          if (msg.kind === 'move' && msg.playerId === 'p0') moves.push(msg);
          server.handle(msg);
        },
        onBotError: (err) => errors.push(String(err)),
      });
      clients.push(client);
      server.connect(playerId, (m) => client.receive(m));
    }
    for (const c of clients) c.join();
    // The whole hand played through, the seat that threw included.
    expect(server.isOver()).toBe(true);
    expect(errors).toEqual(['Error: bot bug on decision 3']);
    expect(moves.length).toBeGreaterThanOrEqual(13);
    // Every move the seat sent was accepted: no error came back to it.
    expect(server.snapshot().hand?.phase.kind).toBe('scoring');
  });
});

describe('pacedBotClient: a throw out of receive is contained', () => {
  it('goes to onError and the server\'s broadcast reaches every other sink', () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(6) });
    const errors: string[] = [];
    const paced = pacedBotClient(server, {
      playerId: 'bot',
      strategy: tacticianBot,
      rng: mulberry32(1),
      def: whist,
      moveDelayMs: 0,
      onError: (err, id) => errors.push(`${id}: ${String(err)}`),
    });
    // Past the strategy's own net: the client itself fails on a push.
    paced.client.receive = () => {
      throw new Error('client bug');
    };
    paced.client.join();
    const later: ServerMessage[] = [];
    for (const id of ['h1', 'h2', 'h3']) {
      server.connect(id, (m) => later.push(m));
      server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId: id });
    }
    // The deal was pushed to the bot (which threw) and then to h1–h3.
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0]).toMatch(/^bot: Error: client bug/);
    expect(later.filter((m) => m.kind === 'state' && m.view !== null).length).toBeGreaterThanOrEqual(3);
    paced.stop();
  });
});

describe('InProcessServer: a sink that throws mid-broadcast', () => {
  const table = (onSinkError?: (err: unknown, playerId: string) => void) => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(7), ...(onSinkError ? { onSinkError } : {}) });
    const inboxes: Record<string, ServerMessage[]> = {};
    for (const id of ['p0', 'p1']) {
      inboxes[id] = [];
      server.connect(id, (m) => inboxes[id]!.push(m));
      server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId: id });
    }
    let thrown = 0;
    server.connect('p2', (m) => {
      if (m.kind === 'state' && m.view !== null) {
        thrown += 1;
        throw new Error('sink bug');
      }
    });
    server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId: 'p2' });
    inboxes['p3'] = [];
    server.connect('p3', (m) => inboxes['p3']!.push(m));
    return { server, inboxes, thrown: () => thrown };
  };

  it('with onSinkError: reported once per throw, and the seats after it still get the push', () => {
    const reported: string[] = [];
    const t = table((err, id) => reported.push(`${id}: ${String(err)}`));
    t.server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId: 'p3' }); // the deal
    expect(t.thrown()).toBe(1);
    expect(reported).toEqual(['p2: Error: sink bug']);
    // p3 (after p2 in seat order) got the deal.
    expect(t.inboxes['p3']!.some((m) => (m.kind === 'state' || m.kind === 'welcome') && m.view !== null)).toBe(true);
    expect(t.inboxes['p0']!.filter((m) => m.kind === 'state' && m.view !== null)).toHaveLength(1);
  });

  it('without the hook: every sink is served first, then the error is rethrown to the caller', () => {
    const t = table();
    expect(() => t.server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId: 'p3' })).toThrow('sink bug');
    expect(t.thrown()).toBe(1);
    expect(t.inboxes['p3']!.some((m) => (m.kind === 'state' || m.kind === 'welcome') && m.view !== null)).toBe(true);
    // The commit stands: the hand was dealt regardless of the sink.
    expect(t.server.snapshot().hand).not.toBeNull();
  });

  it('a sink that throws on a single send (not a broadcast) surfaces at once when no hook takes it', () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(8) });
    server.connect('p0', () => {
      throw new Error('welcome bug');
    });
    expect(() => server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId: 'p0' })).toThrow('welcome bug');
    const spy = vi.fn();
    const quiet = new InProcessServer({ def: whist, rng: mulberry32(8), onSinkError: spy });
    quiet.connect('p0', () => {
      throw new Error('welcome bug');
    });
    quiet.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId: 'p0' });
    expect(spy).toHaveBeenCalledWith(expect.any(Error), 'p0');
    expect(quiet.seatedCount()).toBe(1);
  });
});
