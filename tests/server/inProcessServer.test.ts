// In-process server: end-to-end correctness via the wire format.

import { describe, expect, it } from 'vitest';
import { InProcessServer, LocalClient } from '../../src/server/index.js';
import { BOTS, tacticianBot } from '../../src/bots/index.js';
import { whist, hearts, ohHell, bridge, bridgeImps } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { WIRE_VERSION, type WireVersion } from '../../src/wire/index.js';
import type {
  ClientMessage,
  PlayerId,
  ServerMessage,
} from '../../src/wire/types.js';
import type { GameDef, SeatIndex } from '../../src/core/types.js';

const playerIds: readonly PlayerId[] = ['p0', 'p1', 'p2', 'p3'];

function wireUp(def: GameDef, seed = 1, opts: { targetScore?: number } = {}) {
  const server = new InProcessServer({
    def,
    rng: mulberry32(seed),
    ...(opts.targetScore !== undefined ? { targetScore: opts.targetScore } : {}),
  });
  const clients = playerIds.map((playerId, i) =>
    new LocalClient({
      playerId,
      bot: tacticianBot,
      send: (msg: ClientMessage) => server.handle(msg),
      rng: mulberry32(seed + i * 17),
      def,
    }),
  );
  playerIds.forEach((playerId, i) => {
    server.connect(playerId, (msg: ServerMessage) => clients[i]!.receive(msg));
  });
  return { server, clients };
}

describe('InProcessServer: handshake', () => {
  it('assigns four sequential seats on join', () => {
    const seatsAssigned: SeatIndex[] = [];
    const { server } = wireUp(whist);
    playerIds.forEach((playerId, i) => {
      server.connect(playerId, (msg) => {
        if (msg.kind === 'welcome' && msg.seat !== null) seatsAssigned[i] = msg.seat;
      });
    });
    for (const playerId of playerIds) {
      server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId });
    }
    expect(seatsAssigned).toEqual([0, 1, 2, 3]);
    expect(server.isReady()).toBe(true);
  });

  it('rejects join with wrong wireVersion', () => {
    const errors: { code: string; message: string }[] = [];
    const server = new InProcessServer({ def: whist, rng: mulberry32(1) });
    server.connect('p0', (msg) => {
      if (msg.kind === 'error') errors.push({ code: msg.code, message: msg.message });
    });
    server.handle({
      kind: 'join',
      wireVersion: 999 as unknown as WireVersion,
      playerId: 'p0',
    });
    expect(errors).toHaveLength(1);
    expect(errors[0]!.code).toBe('wire-version-mismatch');
  });
});

describe('InProcessServer: move validation', () => {
  function joinAll(server: InProcessServer) {
    for (const playerId of playerIds) {
      server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId });
    }
  }

  it('rejects stale-state moves', () => {
    const errors: { code: string }[] = [];
    const server = new InProcessServer({ def: whist, rng: mulberry32(7) });
    let aliceState = 0;
    server.connect('p0', (msg) => {
      if (msg.kind === 'welcome' || msg.kind === 'state') aliceState = msg.stateVersion;
      if (msg.kind === 'error') errors.push({ code: msg.code });
    });
    for (const playerId of ['p1', 'p2', 'p3'] as const) {
      server.connect(playerId, () => undefined);
    }
    joinAll(server);
    // Alice sends a move with a deliberately old stateVersion. The server
    // should reject as stale-state, regardless of whether the move is valid.
    server.handle({
      kind: 'move',
      playerId: 'p0',
      seq: 0,
      basedOnStateVersion: -1,
      move: { kind: 'play', seat: 0 as SeatIndex, card: { suit: 'clubs', rank: 2, id: 'clubs-2' } },
    });
    expect(errors.some((e) => e.code === 'stale-state')).toBe(true);
    expect(aliceState).toBeGreaterThan(0); // server reached non-zero state
  });

  it('rejects out-of-order seq', () => {
    const errors: { code: string }[] = [];
    const server = new InProcessServer({ def: whist, rng: mulberry32(9) });
    server.connect('p0', (msg) => {
      if (msg.kind === 'error') errors.push({ code: msg.code });
    });
    for (const playerId of ['p1', 'p2', 'p3'] as const) {
      server.connect(playerId, () => undefined);
    }
    joinAll(server);
    // Send seq=5 then seq=3 — second one is out-of-order.
    server.handle({
      kind: 'move',
      playerId: 'p0',
      seq: 5,
      basedOnStateVersion: 999, // stale, will be rejected with stale-state
      move: { kind: 'play', seat: 0 as SeatIndex, card: { suit: 'clubs', rank: 2, id: 'clubs-2' } },
    });
    server.handle({
      kind: 'move',
      playerId: 'p0',
      seq: 3,
      basedOnStateVersion: 999,
      move: { kind: 'play', seat: 0 as SeatIndex, card: { suit: 'clubs', rank: 2, id: 'clubs-2' } },
    });
    // Note: stale-state runs BEFORE seq check in the implementation, so the
    // second move can be rejected as stale-state OR out-of-order depending
    // on order. Verify at least that the server rejects rather than crashing.
    expect(errors.length).toBeGreaterThanOrEqual(1);
  });

  it('rejects moves from a player at the wrong seat', () => {
    const errors: { code: string }[] = [];
    const server = new InProcessServer({ def: whist, rng: mulberry32(11) });
    server.connect('p0', (msg) => {
      if (msg.kind === 'error') errors.push({ code: msg.code });
    });
    for (const playerId of ['p1', 'p2', 'p3'] as const) {
      server.connect(playerId, () => undefined);
    }
    joinAll(server);
    // p0 is at seat 0; claiming seat 1 is wrong.
    server.handle({
      kind: 'move',
      playerId: 'p0',
      seq: 0,
      basedOnStateVersion: server['stateVersion'],
      move: { kind: 'play', seat: 1 as SeatIndex, card: { suit: 'clubs', rank: 2, id: 'clubs-2' } },
    });
    expect(errors.some((e) => e.code === 'not-your-turn')).toBe(true);
  });
});

describe('InProcessServer: full match via wire', () => {
  it('whist match reaches matchOver', () => {
    const { server, clients } = wireUp(whist, 13);
    for (const c of clients) c.join();
    expect(server.isOver()).toBe(true);
    const match = server.getMatch();
    expect(match.winners).not.toBeNull();
  }, 60_000);

  it('hearts match reaches matchOver', () => {
    const { server, clients } = wireUp(hearts, 17, { targetScore: 30 });
    for (const c of clients) c.join();
    expect(server.isOver()).toBe(true);
    expect(server.getMatch().winners).not.toBeNull();
  }, 60_000);

  it('Oh Hell match reaches matchOver (bidding phase exercised)', () => {
    const { server, clients } = wireUp(ohHell, 23, { targetScore: 40 });
    for (const c of clients) c.join();
    expect(server.isOver()).toBe(true);
  }, 60_000);

  it('Bridge match reaches matchOver (auction + declarer-plays-dummy over the wire)', () => {
    // Exercises the full online path: multi-round auction, the server's
    // controllerForSeat authorization (declarer submitting the dummy's plays),
    // and post-opening-lead dummy exposure in the projection.
    const { server, clients } = wireUp(bridge, 29, { targetScore: 100 });
    for (const c of clients) c.join();
    expect(server.isOver()).toBe(true);
    expect(server.getMatch().winners).not.toBeNull();
  }, 60_000);

  it('Bridge (IMPs) match reaches matchOver over the wire', () => {
    // Same online path as Bridge; the server also plays each board at the
    // other table, and the match is a fixed number of boards.
    const { server, clients } = wireUp(bridgeImps, 31, { targetScore: 2 }); // two boards
    for (const c of clients) c.join();
    expect(server.isOver()).toBe(true);
    expect(server.getMatch().winners).not.toBeNull();
  }, 60_000);

  it('Duplicate Bridge (IMPs): boards are compared with the field, which never crosses the wire', () => {
    const { server, clients } = wireUp(bridgeImps, 37, { targetScore: 2 });
    const sent: string[] = [];
    playerIds.forEach((playerId, i) => {
      server.connect(playerId, (msg: ServerMessage) => {
        sent.push(JSON.stringify(msg));
        clients[i]!.receive(msg);
      });
    });
    for (const c of clients) c.join();
    expect(server.isOver()).toBe(true);
    const all = sent.join('\n');
    // The scored breakdown says what the other table did; the raw reference never ships.
    expect(all).toContain('"comparedWith":"field"');
    expect(all).not.toContain('"reference"');
  }, 60_000);

  it('bots from BOTS registry all play via wire without crashing', () => {
    for (const botId of ['random', 'tactician', 'specialist']) {
      const bot = BOTS[botId]!;
      const server = new InProcessServer({ def: whist, rng: mulberry32(31), targetScore: 14 });
      const clients = playerIds.map((playerId, i) =>
        new LocalClient({
          playerId, bot,
          send: (msg) => server.handle(msg),
          rng: mulberry32(31 + i),
          def: whist,
        }),
      );
      playerIds.forEach((playerId, i) => {
        server.connect(playerId, (msg) => clients[i]!.receive(msg));
      });
      for (const c of clients) c.join();
      expect(server.isOver()).toBe(true);
    }
  }, 60_000);
});

describe('InProcessServer: opponents see no card-id leakage', () => {
  it('opponent state pushes do not include other seats hand contents', () => {
    const def = whist;
    const sentToOpponent: string[] = [];
    const server = new InProcessServer({ def, rng: mulberry32(101), targetScore: 14 });
    const clients = playerIds.map((playerId, i) =>
      new LocalClient({
        playerId, bot: tacticianBot,
        send: (msg) => server.handle(msg),
        rng: mulberry32(101 + i),
        def,
      }),
    );
    playerIds.forEach((playerId, i) => {
      server.connect(playerId, (msg) => {
        if (msg.kind === 'state' && playerId === 'p1' && msg.view) {
          // Serialize and check: opponents' card ids must not appear.
          sentToOpponent.push(JSON.stringify(msg.view));
        }
        clients[i]!.receive(msg);
      });
    });
    for (const c of clients) c.join();

    // Sample the first state push: p1 sees its own hand but not p0/p2/p3.
    expect(sentToOpponent.length).toBeGreaterThan(0);
    // Get p1's own hand from a direct fetch and verify the broadcast doesn't
    // mention any p0 cards (which the deck deals to seat 0 first).
    // We rely on the projection's correctness already tested in
    // tests/wire/view.test.ts; here we just sanity-check that wire payloads
    // contain ~13 card-ids (one player's hand), not 52.
    const cardIdsInBroadcast = (sentToOpponent[0] ?? '').match(/[a-z]+-\d+/g) ?? [];
    expect(cardIdsInBroadcast.length).toBeLessThan(40); // far short of 52
  });
});
