// A friends' table seats Bridge bots in their names' bidding styles
// (bots/tableStyles.ts): the server's fill bots are handed the same
// `agreements.styles` a screen at the table works out from the seat names and
// the presence the server sends, and a bot that partners a person stays Standard.

import { describe, expect, it } from 'vitest';
import '../../src/bots/allBotKits.js';
import { InProcessServer, LocalClient, fillSeatsWithBots } from '../../src/server/index.js';
import { tacticianBot } from '../../src/bots/index.js';
import { tableStyles } from '../../src/bots/tableStyles.js';
import { bridge } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import type { BotContext, BotStrategy } from '../../src/bots/types.js';
import type { BiddingAgreements, SeatIndex } from '../../src/core/types.js';
import type { ClientMessage, ServerMessage } from '../../src/wire/types.js';

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

describe('Bridge bots at a friends’ table bid in their names’ styles', () => {
  it('hands each fill bot the styles the seat names give, with the person’s partner Standard', async () => {
    const seen = new Map<SeatIndex, BiddingAgreements | undefined>();
    const spy: BotStrategy = {
      ...tacticianBot,
      // Its own id: no level stands below it, so no regular plays down here (bots/form.ts has its own tests).
      id: 'spy',
      chooseCall: (ctx: BotContext) => {
        seen.set(ctx.seat, ctx.agreements);
        return tacticianBot.chooseCall!(ctx);
      },
    };
    // Seeds until a table whose opponents are not both even-tempered (most are not).
    for (let seed = 1; seed <= 12; seed++) {
      seen.clear();
      const server = new InProcessServer({ def: bridge, rng: mulberry32(100 + seed) });
      let presence: readonly string[] | null = null;
      const human = new LocalClient({
        playerId: 'human-1',
        bot: tacticianBot,
        send: (msg: ClientMessage) => server.handle(msg),
        rng: mulberry32(seed),
        def: bridge,
      });
      server.connect('human-1', (msg: ServerMessage) => {
        if ((msg.kind === 'welcome' || msg.kind === 'state') && msg.presence) presence = msg.presence;
        human.receive(msg);
      });
      human.join();
      const fill = fillSeatsWithBots(server, { def: bridge, count: 3, seed: 40 + seed, strategy: spy });
      const deadline = Date.now() + 20_000;
      while (seen.size < 3 && !server.isOver() && Date.now() < deadline) await sleep(5);
      fill.stop();
      const mySeat = server.seatOf('human-1')!;
      const expected = tableStyles(server.seatNames(), (s) => presence?.[s] === 'bot', bridge.partnerships);
      if (expected === undefined) continue;
      const partner = ((mySeat + 2) % 4) as SeatIndex;
      expect(expected[mySeat]).toBe('standard');
      expect(expected[partner]).toBe('standard');
      expect(seen.size).toBe(3);
      for (const [seat, agreements] of seen) {
        expect(seat).not.toBe(mySeat);
        expect(agreements).toEqual({ systems: ['sa', 'sa'], styles: expected });
      }
      return;
    }
    throw new Error('no table in twelve had a styled opponent');
  });
});
