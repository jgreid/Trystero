// Server-side bot fill: a partial table tops up with bot-driven LocalClients
// and the match deals + plays to completion without four real connections.

import { describe, expect, it } from 'vitest';
import {
  InProcessServer,
  LocalClient,
  fillSeatsWithBots,
} from '../../src/server/index.js';
import { tacticianBot } from '../../src/bots/index.js';
import { ninetyNine, whist } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import type { ClientMessage, ServerMessage } from '../../src/wire/types.js';

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitFor(cond: () => boolean, timeoutMs = 20_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!cond() && Date.now() < deadline) await sleep(5);
}

/** Seat a synchronous, tactician-driven "human" client. */
function seatHuman(server: InProcessServer, playerId: string, seed: number): LocalClient {
  const client = new LocalClient({
    playerId,
    bot: tacticianBot,
    send: (msg: ClientMessage) => server.handle(msg),
    rng: mulberry32(seed),
    def: whist,
  });
  server.connect(playerId, (msg: ServerMessage) => client.receive(msg));
  client.join();
  return client;
}

describe('fillSeatsWithBots', () => {
  it('a lone human + 3 bots deals immediately and plays to completion', async () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(11), targetScore: 3 });
    const human = seatHuman(server, 'human-1', 5);
    expect(server.isReady()).toBe(false);

    const fill = fillSeatsWithBots(server, { def: whist, count: 3, seed: 42 });
    expect(fill.botIds).toHaveLength(3);
    for (const id of fill.botIds) expect(id).toMatch(/^bot-\d-/);
    // Joins are synchronous, so the table is full (and dealt) on return.
    expect(server.isReady()).toBe(true);

    await waitFor(() => server.isOver());
    expect(server.isOver()).toBe(true);
    expect(human.isDone()).toBe(true);
    fill.stop();
  });

  it('a room reserving 2 bot seats still waits for the second human', async () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(12), targetScore: 3 });
    seatHuman(server, 'h1', 1);
    const fill = fillSeatsWithBots(server, { def: whist, count: 2, seed: 43 });
    expect(server.seatedCount()).toBe(3);
    expect(server.isReady()).toBe(false);

    const h2 = seatHuman(server, 'h2', 2);
    expect(server.isReady()).toBe(true);
    await waitFor(() => server.isOver());
    expect(server.isOver()).toBe(true);
    expect(h2.isDone()).toBe(true);
    fill.stop();
  });

  it('filling beyond the free seats is contained: table stays at four and plays', async () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(13), targetScore: 3 });
    seatHuman(server, 'h1', 1);
    seatHuman(server, 'h2', 2);
    seatHuman(server, 'h3', 3);
    // Only one seat is free; the surplus bots' joins bounce off as
    // table-full errors, which LocalClient ignores.
    const fill = fillSeatsWithBots(server, { def: whist, count: 3, seed: 44 });
    expect(server.seatedCount()).toBe(4);
    // The bounced ids left nothing behind: no bot mark, no sink.
    const bounced = fill.botIds.filter((id) => server.seatOf(id) === undefined);
    expect(bounced).toHaveLength(2);
    for (const id of bounced) {
      expect(server.isBotDriven(id)).toBe(false);
      expect(server.isConnected(id)).toBe(false);
    }
    await waitFor(() => server.isOver());
    expect(server.isOver()).toBe(true);
    fill.stop();
  });

  it('stop() cancels scheduled bot moves', async () => {
    const botMoves: string[] = [];
    const server = new InProcessServer({
      def: whist,
      rng: mulberry32(14),
      targetScore: 3,
      onTrace: (e) => {
        if (e.direction === 'in' && e.msg.kind === 'move' && e.msg.playerId.startsWith('bot-')) {
          botMoves.push(e.msg.playerId);
        }
      },
    });
    seatHuman(server, 'h1', 1);
    const fill = fillSeatsWithBots(server, {
      def: whist,
      count: 3,
      seed: 45,
      moveDelayMs: 30,
    });
    // The deal happened (table full), but every bot move sits on a ≥30ms
    // timer — stopping now must cancel them all.
    expect(server.isReady()).toBe(true);
    fill.stop();
    await sleep(150);
    expect(botMoves).toHaveLength(0);
    expect(server.isOver()).toBe(false);
  });
});

describe('a three-player game (Ninety-Nine)', () => {
  function seat99(server: InProcessServer, playerId: string, seed: number): LocalClient {
    const client = new LocalClient({
      playerId,
      bot: tacticianBot,
      send: (msg: ClientMessage) => server.handle(msg),
      rng: mulberry32(seed),
      def: ninetyNine,
    });
    server.connect(playerId, (msg: ServerMessage) => client.receive(msg));
    client.join();
    return client;
  }

  it('deals once three seats are taken and never seats anyone in the empty chair', async () => {
    const server = new InProcessServer({ def: ninetyNine, rng: mulberry32(21), targetScore: 40 });
    expect(server.tableSize()).toBe(3);
    const human = seat99(server, 'h1', 1);
    // A lobby that asks for three bots gets two: the third bounces off.
    const fill = fillSeatsWithBots(server, { def: ninetyNine, count: 3, seed: 45 });
    expect(server.seatedCount()).toBe(3);
    expect(server.isReady()).toBe(true);
    await waitFor(() => server.isOver());
    expect(server.isOver()).toBe(true);
    expect(human.isDone()).toBe(true);
    fill.stop();
  });
});
