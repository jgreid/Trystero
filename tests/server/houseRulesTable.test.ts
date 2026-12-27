// A served table (a friends' room) plays house rules: `ServerOptions.houseRules`
// reaches the match, every seat's view names the rules in force, the scoring
// follows them (Under the Rose's "a made bid is worth 5"), and a snapshot
// carries them through a restore with no option given.

import { describe, expect, it } from 'vitest';
import { InProcessServer, LocalClient, fillSeatsWithBots } from '../../src/server/index.js';
import { tacticianBot } from '../../src/bots/index.js';
import { underTheRose } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { ROSE_MADE_FIVE, ROSE_MADE_LOW, ROSE_RIGHT_DOUBLE } from '../../src/modules/underTheRose.js';
import type { ClientMessage, ServerMessage } from '../../src/wire/types.js';
import type { HandScoreResult } from '../../src/core/types.js';

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
async function waitFor(cond: () => boolean, timeoutMs = 30_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!cond() && Date.now() < deadline) await sleep(5);
}

/** A table of one recorded seat and three bots, played to the end; what the seat was told. */
async function playTable(houseRules: Readonly<Record<string, boolean>> | undefined, seed: number) {
  const server = new InProcessServer({ def: underTheRose, rng: mulberry32(seed), targetScore: 4, handSummaryMs: 1, ...(houseRules ? { houseRules } : {}) });
  const seen: ServerMessage[] = [];
  const client = new LocalClient({ playerId: 'friend', bot: tacticianBot, send: (msg: ClientMessage) => server.handle(msg), rng: mulberry32(seed + 1), def: underTheRose });
  server.connect('friend', (msg: ServerMessage) => {
    seen.push(msg);
    client.receive(msg);
  });
  client.join();
  const fill = fillSeatsWithBots(server, { def: underTheRose, count: 3, seed: seed + 2 });
  await waitFor(() => server.isOver());
  expect(server.isOver()).toBe(true);
  fill.stop();
  const views = seen.flatMap((m) => (m.kind === 'state' || m.kind === 'welcome' ? [m] : []));
  const results = views.flatMap((m) => (m.view !== null && m.view.phase.kind === 'scoring' ? [m.view.phase.result] : []));
  return { server, views, results };
}

const madeRows = (results: readonly HandScoreResult[]) =>
  results.flatMap((r) => r.breakdown).filter((b) => b['made'] === true) as { tricks: number; bidPoints: number }[];

describe('a served table plays its house rules', () => {
  it('a made bid is worth 5 at a table created with that rule, and every view says so', async () => {
    const { views, results, server } = await playTable({ [ROSE_MADE_FIVE]: true }, 71);
    expect(views.length).toBeGreaterThan(0);
    for (const m of views) expect(m.match.houseRules).toEqual({ [ROSE_MADE_FIVE]: true, [ROSE_RIGHT_DOUBLE]: false });
    const made = madeRows(results);
    expect(made.length).toBeGreaterThan(0);
    for (const row of made) expect(row.bidPoints).toBe(ROSE_MADE_LOW + row.tricks);

    // The rules ride in the snapshot: a restore asks for none and keeps them.
    const restored = InProcessServer.restore({ def: underTheRose, rng: mulberry32(1) }, JSON.parse(JSON.stringify(server.snapshot())) as ReturnType<InProcessServer['snapshot']>);
    expect(restored.snapshot().match.houseRules).toEqual({ [ROSE_MADE_FIVE]: true, [ROSE_RIGHT_DOUBLE]: false });
  });

  it('a table created with no rules plays the game as shipped', async () => {
    const { views, results } = await playTable(undefined, 72);
    for (const m of views) expect(m.match.houseRules).toEqual({ [ROSE_MADE_FIVE]: false, [ROSE_RIGHT_DOUBLE]: false });
    const made = madeRows(results);
    expect(made.length).toBeGreaterThan(0);
    for (const row of made) expect(row.bidPoints).toBe(10 + row.tricks);
  });
});
