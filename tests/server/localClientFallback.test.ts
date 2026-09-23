// LocalClient robustness: a bot that emits an illegal move must not wedge the
// wire match. Without the driver's legalize-or-fallback step, the server rejects
// the move (an `error` message LocalClient ignores) and the cheating seat never
// advances — the hand hangs forever. With it, the seat degrades to legal play
// and the match still completes.

import { describe, expect, it } from 'vitest';
import { InProcessServer, LocalClient, fillSeatsWithBots } from '../../src/server/index.js';
import { tacticianBot } from '../../src/bots/index.js';
import type { BotStrategy } from '../../src/bots/index.js';
import { whist } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import type { ClientMessage, ServerMessage } from '../../src/wire/types.js';

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
async function waitFor(cond: () => boolean, timeoutMs = 20_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!cond() && Date.now() < deadline) await sleep(5);
}

// A bot that always tries to play a card it does not hold. Whist has no bidding
// or passing phase, so `chooseCard` is the only policy it needs.
const cheatBot: BotStrategy = {
  id: 'cheat',
  name: 'Cheat',
  chooseCard: () => ({ suit: 'clubs', rank: 2, id: '__never-in-hand' }),
};

describe('LocalClient: an illegal bot move degrades to legal play', () => {
  it('a cheating bot seat does not wedge the match', async () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(21), targetScore: 3 });

    // Seat the cheating bot as the lone "human", then fill the rest with bots.
    const cheat = new LocalClient({
      playerId: 'cheat-1',
      bot: cheatBot,
      send: (msg: ClientMessage) => server.handle(msg),
      rng: mulberry32(99),
      def: whist,
    });
    server.connect('cheat-1', (msg: ServerMessage) => cheat.receive(msg));
    cheat.join();

    const fill = fillSeatsWithBots(server, { def: whist, count: 3, seed: 42 });
    expect(server.isReady()).toBe(true);

    // If the cheat wedged the table this never becomes true and waitFor times out.
    await waitFor(() => server.isOver());
    expect(server.isOver()).toBe(true);
    expect(cheat.isDone()).toBe(true);
    fill.stop();
  });

  it('sanity: an all-tactician table also completes (control)', async () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(22), targetScore: 3 });
    const human = new LocalClient({
      playerId: 'h1',
      bot: tacticianBot,
      send: (msg: ClientMessage) => server.handle(msg),
      rng: mulberry32(1),
      def: whist,
    });
    server.connect('h1', (msg: ServerMessage) => human.receive(msg));
    human.join();
    const fill = fillSeatsWithBots(server, { def: whist, count: 3, seed: 43 });
    await waitFor(() => server.isOver());
    expect(server.isOver()).toBe(true);
    fill.stop();
  });
});
