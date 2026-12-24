// A friends' table seats a regular a level down in one of its worst games
// (bots/form.ts): the server's fill bot whose name says so never asks the
// table's own bot for a move (it plays the one below), the other bots do, and
// at a partnership game a bot that partners a person is spared.

import { describe, expect, it } from 'vitest';
import '../../src/bots/allBotKits.js';
import { InProcessServer, LocalClient, fillSeatsWithBots } from '../../src/server/index.js';
import { tacticianBot } from '../../src/bots/index.js';
import { playsDown } from '../../src/bots/form.js';
import { hearts, whist } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import type { BotContext, BotStrategy } from '../../src/bots/types.js';
import type { GameDef, SeatIndex } from '../../src/core/types.js';
import type { ClientMessage, ServerMessage } from '../../src/wire/types.js';

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Seat one person and three fill bots; play until `tricks` cards have been asked of the table's own bot. Returns who asked it, and who should not have. */
async function table(def: GameDef, seed: number): Promise<{ readonly asked: ReadonlySet<SeatIndex>; readonly down: readonly SeatIndex[]; readonly mine: SeatIndex; readonly over: boolean }> {
  const asked = new Set<SeatIndex>();
  let cards = 0;
  const spy: BotStrategy = {
    ...tacticianBot,
    chooseCard: (ctx: BotContext) => {
      asked.add(ctx.seat);
      cards++;
      return tacticianBot.chooseCard(ctx);
    },
  };
  const server = new InProcessServer({ def, rng: mulberry32(700 + seed) });
  let presence: readonly string[] | null = null;
  const human = new LocalClient({ playerId: 'human-1', bot: tacticianBot, send: (msg: ClientMessage) => server.handle(msg), rng: mulberry32(seed), def });
  server.connect('human-1', (msg: ServerMessage) => {
    if ((msg.kind === 'welcome' || msg.kind === 'state') && msg.presence) presence = msg.presence;
    human.receive(msg);
  });
  human.join();
  const fill = fillSeatsWithBots(server, { def, count: 3, seed: 90 + seed, strategy: spy });
  const deadline = Date.now() + 20_000;
  while (cards < 30 && !server.isOver() && Date.now() < deadline) await sleep(5);
  fill.stop();
  const mine = server.seatOf('human-1')!;
  const names = server.seatNames();
  const down = ([0, 1, 2, 3] as SeatIndex[]).filter((s) => playsDown(def.id, names, (x) => presence?.[x] === 'bot', def.partnerships, s));
  return { asked, down, mine, over: cards < 30 };
}

describe('a regular in one of its worst games at a friends’ table', () => {
  it('plays the bot a level down, and the other bots play the table’s own', async () => {
    // Seeds until a table with such a regular among the three (about half have one).
    for (let seed = 1; seed <= 30; seed++) {
      const t = await table(hearts, seed);
      if (t.down.length === 0 || t.down.length === 3) continue;
      expect(t.over).toBe(false);
      for (const seat of [0, 1, 2, 3] as SeatIndex[]) {
        if (seat === t.mine) continue;
        expect(t.asked.has(seat), `seat ${seat}`).toBe(!t.down.includes(seat));
      }
      return;
    }
    throw new Error('no table in thirty had a regular in a worst game');
  });

  it('spares the bot that partners the person', async () => {
    for (let seed = 1; seed <= 12; seed++) {
      const t = await table(whist, seed);
      const partner = ((t.mine + 2) % 4) as SeatIndex;
      expect(t.down).not.toContain(partner);
      expect(t.asked.has(partner)).toBe(true);
    }
  });
});
