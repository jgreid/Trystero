// Seat presence on the wire (V3_HARDENING_PLAN B1).
//
// Every welcome / state carries a per-seat `presence` tuple, and a change
// that only affects presence re-pushes `state` with an unchanged
// stateVersion: a seat bound before the deal, a seated player's sink
// dropping or re-attaching, a bot marked or unmarked. The changed player's
// own fresh sink never gets a push before its handshake reply.

import { describe, expect, it } from 'vitest';
import { whist } from '../../src/games/index.js';
import { InProcessServer, LocalClient, fillSeatsWithBots, pacedBotClient } from '../../src/server/index.js';
import { tacticianBot } from '../../src/bots/index.js';
import type { ClientMessage } from '../../src/wire/types.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { WIRE_VERSION } from '../../src/wire/types.js';
import type { ServerMessage } from '../../src/wire/types.js';

type Inbox = ServerMessage[];
const states = (inbox: Inbox) =>
  inbox.filter((m): m is Extract<ServerMessage, { kind: 'state' }> => m.kind === 'state');
const welcomes = (inbox: Inbox) =>
  inbox.filter((m): m is Extract<ServerMessage, { kind: 'welcome' }> => m.kind === 'welcome');

function seatHuman(server: InProcessServer, id: string): Inbox {
  const inbox: Inbox = [];
  server.connect(id, (m) => inbox.push(m));
  server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId: id });
  return inbox;
}

describe('presence: welcome and pre-deal seat pushes', () => {
  it('the welcome carries presence; earlier seats learn a seat filled without a view', () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(1) });
    const p1 = seatHuman(server, 'p1');
    expect(welcomes(p1)[0]!.presence).toEqual(['connected', 'empty', 'empty', 'empty']);
    expect(states(p1)).toHaveLength(0);

    const p2 = seatHuman(server, 'p2');
    expect(welcomes(p2)[0]!.presence).toEqual(['connected', 'connected', 'empty', 'empty']);
    // p1 was told, with no view (nothing dealt) and the version unchanged.
    const push = states(p1).at(-1)!;
    expect(push.presence).toEqual(['connected', 'connected', 'empty', 'empty']);
    expect(push.view).toBeNull();
    expect(push.stateVersion).toBe(welcomes(p1)[0]!.stateVersion);
    // p2's own sink got only its welcome.
    expect(states(p2)).toHaveLength(0);
  });

  it('a spectator sees presence too, and never appears in it', () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(1) });
    seatHuman(server, 'p1');
    const watcher: Inbox = [];
    server.connect('watcher', (m) => watcher.push(m));
    server.handle({ kind: 'spectate', wireVersion: WIRE_VERSION, playerId: 'watcher' });
    expect(welcomes(watcher)[0]!.presence).toEqual(['connected', 'empty', 'empty', 'empty']);
    seatHuman(server, 'p2');
    expect(states(watcher).at(-1)!.presence).toEqual(['connected', 'connected', 'empty', 'empty']);
    expect(server.presence()).toEqual(['connected', 'connected', 'empty', 'empty']);
  });

  it('fill bots are "bot" from their first appearance', () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(1) });
    const fill = fillSeatsWithBots(server, { def: whist, count: 3, seed: 7 });
    const human = seatHuman(server, 'me');
    expect(welcomes(human)[0]!.presence).toEqual(['bot', 'bot', 'bot', 'connected']);
    // The deal's broadcast carries it too.
    expect(states(human).at(-1)!.presence).toEqual(['bot', 'bot', 'bot', 'connected']);
    for (const id of fill.botIds) expect(server.isBotDriven(id)).toBe(true);
    fill.stop();
  });
});

describe('presence: transport drops and returns', () => {
  function table() {
    const server = new InProcessServer({ def: whist, rng: mulberry32(2) });
    const inboxes = new Map<string, Inbox>();
    for (const id of ['p1', 'p2', 'p3', 'p4']) inboxes.set(id, seatHuman(server, id));
    return { server, inboxes };
  }

  it('a dropped seat is "away" for the others at the same stateVersion; its return is pushed to the others only', () => {
    const { server, inboxes } = table();
    const version = states(inboxes.get('p1')!).at(-1)!.stateVersion;
    const p3Before = inboxes.get('p3')!.length;

    server.disconnect('p3');
    expect(server.presence()).toEqual(['connected', 'connected', 'away', 'connected']);
    for (const id of ['p1', 'p2', 'p4']) {
      const push = states(inboxes.get(id)!).at(-1)!;
      expect(push.presence).toEqual(['connected', 'connected', 'away', 'connected']);
      expect(push.stateVersion).toBe(version);
      expect(push.view).not.toBeNull(); // the current hand, so a reconnect-agnostic client can just render it
    }
    // The dropped sink got nothing (it is gone).
    expect(inboxes.get('p3')!).toHaveLength(p3Before);

    // A fresh sink for p3: the others see it, p3's new sink does not (its
    // rejoin welcome carries the same presence).
    const fresh: Inbox = [];
    server.connect('p3', (m) => fresh.push(m));
    expect(fresh).toHaveLength(0);
    expect(states(inboxes.get('p1')!).at(-1)!.presence).toEqual(['connected', 'connected', 'connected', 'connected']);
    server.handle({ kind: 'rejoin', wireVersion: WIRE_VERSION, playerId: 'p3', lastStateVersion: version });
    expect(welcomes(fresh)[0]!.presence).toEqual(['connected', 'connected', 'connected', 'connected']);
  });

  it('a spectator or stranger dropping changes nothing', () => {
    const { server, inboxes } = table();
    const watcher: Inbox = [];
    server.connect('watcher', (m) => watcher.push(m));
    server.handle({ kind: 'spectate', wireVersion: WIRE_VERSION, playerId: 'watcher' });
    const before = inboxes.get('p1')!.length;
    server.disconnect('watcher');
    server.disconnect('nobody');
    expect(inboxes.get('p1')!).toHaveLength(before);
  });

  it('markBot / unmarkBot flip a seated id between "bot" and its sink state', () => {
    const { server, inboxes } = table();
    server.disconnect('p2');
    server.markBot('p2');
    expect(server.presence()[1]).toBe('bot');
    expect(states(inboxes.get('p1')!).at(-1)!.presence![1]).toBe('bot');
    server.markBot('p2'); // idempotent: no extra push
    const n = inboxes.get('p1')!.length;
    server.markBot('p2');
    expect(inboxes.get('p1')!).toHaveLength(n);
    server.unmarkBot('p2');
    expect(server.presence()[1]).toBe('away'); // still no sink
    expect(states(inboxes.get('p1')!).at(-1)!.presence![1]).toBe('away');
    // Marking an unseated id is remembered but pushes nothing.
    const m = inboxes.get('p1')!.length;
    server.markBot('later');
    expect(inboxes.get('p1')!).toHaveLength(m);
    expect(server.isBotDriven('later')).toBe(true);
  });

  it('a mid-match leave keeps the seat and reads it away (wire v3)', () => {
    const { server, inboxes } = table();
    server.handle({ kind: 'leave', playerId: 'p4' });
    expect(server.presence()).toEqual(['connected', 'connected', 'connected', 'away']);
    expect(states(inboxes.get('p1')!).at(-1)!.presence).toEqual(['connected', 'connected', 'connected', 'away']);
    expect(server.seatOf('p4')).toBe(3);
  });

  it('a pre-deal leave empties the seat and forgets a bot mark', () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(1) });
    const p1 = seatHuman(server, 'p1');
    seatHuman(server, 'p2');
    server.markBot('p2');
    server.handle({ kind: 'leave', playerId: 'p2' });
    expect(server.presence()).toEqual(['connected', 'empty', 'empty', 'empty']);
    expect(states(p1).at(-1)!.presence).toEqual(['connected', 'empty', 'empty', 'empty']);
    expect(server.isBotDriven('p2')).toBe(false);
  });
});

describe('presence: a sink that drops its player mid-broadcast', () => {
  it('every later recipient still gets the tuple that drop produced', () => {
    // The Worker's MatchRoom and the e2e room server call `disconnect()` from
    // inside a sink whose socket send threw. The broadcast in progress must
    // not hand the seats after it the presence it started with.
    const server = new InProcessServer({ def: whist, rng: mulberry32(3) });
    const p1 = seatHuman(server, 'p1');
    const p2: Inbox = [];
    let dropped = false;
    server.connect('p2', (m) => {
      p2.push(m);
      if (m.kind === 'state' && m.view !== null && !dropped) {
        dropped = true;
        server.disconnect('p2');
      }
    });
    server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId: 'p2' });
    const p3 = seatHuman(server, 'p3');
    const p4 = seatHuman(server, 'p4'); // the deal: p2 drops while it is being pushed
    expect(dropped).toBe(true);
    const after = ['connected', 'away', 'connected', 'connected'];
    expect(server.presence()).toEqual(after);
    for (const inbox of [p1, p3, p4]) expect(states(inbox).at(-1)!.presence).toEqual(after);
  });
});

describe('presence: a bot taking a seat', () => {
  it('is one push, not two (the mark, then the sink)', () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(2) });
    const p1 = seatHuman(server, 'p1');
    for (const id of ['p2', 'p3', 'p4']) seatHuman(server, id);
    server.disconnect('p3');
    const before = p1.length;
    const paced = pacedBotClient(server, {
      playerId: 'p3',
      strategy: tacticianBot,
      rng: mulberry32(1),
      def: whist,
      moveDelayMs: 0,
    });
    paced.client.rejoin();
    expect(p1).toHaveLength(before + 1);
    expect(states(p1).at(-1)!.presence).toEqual(['connected', 'connected', 'bot', 'connected']);
    paced.stop();
  });
});

describe('presence: the reference bot client treats a repeated stateVersion as a re-render', () => {
  it('LocalClient decides once per version, so a presence-only push costs no second move', () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(4) });
    seatHuman(server, 'p0'); // seat 0 deals the first hand, so seat 1 leads it
    const sent: ClientMessage[] = [];
    // A recording client at seat 1: its moves are captured, not delivered,
    // so the server never advances and every later push repeats the version.
    const client = new LocalClient({
      playerId: 'bot1',
      bot: tacticianBot,
      send: (m) => {
        sent.push(m);
        if (m.kind !== 'move') server.handle(m);
      },
      rng: mulberry32(1),
      def: whist,
    });
    server.connect('bot1', (m) => client.receive(m));
    client.join();
    for (const id of ['p2', 'p3']) seatHuman(server, id);
    const moves = () => sent.filter((m) => m.kind === 'move').length;
    expect(moves()).toBe(1); // on lead after the deal: one decision
    server.disconnect('p2');
    server.connect('p2', () => {});
    server.markBot('p3');
    server.detachBot('p3');
    expect(moves()).toBe(1);
  });
});
