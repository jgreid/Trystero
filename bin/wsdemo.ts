// WebSocket multiplayer demo.
//
// Spins up a WsServer on an ephemeral port, connects four bot-driven
// WsClients (over real WebSocket frames), plays one full match, and prints
// per-socket trace events. Optionally attaches a spectator client to show
// the read-only projection.
//
// Usage:
//   npm run wsdemo                                 # whist + tacticians, no spectator
//   npm run wsdemo -- hearts                       # other game
//   npm run wsdemo -- whist --spectate             # add a spectator client
//   npm run wsdemo -- whist quiet                  # less chatter
//
// Unlike `npm run demo` (which uses synchronous in-process callbacks), this
// demo exercises the actual WS adapter, encode/decode round-trip, and the
// `disconnect`-by-socket-drop / `rejoin` paths.

import { setTimeout as delay } from 'node:timers/promises';
import { BOTS } from '../src/bots/index.js';
import {
  diminishingWhist,
  hearts,
  ohHell,
  sloppySeconds,
  spades,
  whist,
  wizard,
} from '../src/games/index.js';
import type { GameDef } from '../src/core/types.js';
import { mulberry32 } from '../src/modules/prng.js';
import { WsServer, WsClient } from '../src/server/index.js';

const GAMES: Record<string, GameDef> = {
  sloppySeconds, whist, ohHell, hearts, wizard, diminishingWhist, spades,
};

const positional = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const gameId = positional[0] ?? 'whist';
const mode = positional[1] ?? 'verbose';
const verbose = mode !== 'quiet';
const spectate = process.argv.includes('--spectate');

const lookupDef = (id: string): GameDef => {
  const g = GAMES[id];
  if (!g) {
    console.error(`unknown game: ${id}. options: ${Object.keys(GAMES).join(', ')}`);
    process.exit(2);
  }
  return g;
};
const def = lookupDef(gameId);

async function main(): Promise<void> {
  const server = new WsServer({
    def,
    rng: mulberry32(2026),
    port: 0,
    host: '127.0.0.1',
    onSocketEvent: (e) => {
      if (!verbose) return;
      if (e.kind === 'open') console.log(`   [ws]      ← open      ${e.remote}`);
      if (e.kind === 'bind') console.log(`   [ws]      ⇄ bind      ${e.remote} → ${e.playerId}`);
      if (e.kind === 'close') console.log(`   [ws]      → close     ${e.remote} (${e.code} ${e.reason})`);
      if (e.kind === 'rx-error') console.log(`   [ws]      ! rx-err   ${e.remote}: ${e.code} ${e.message}`);
      if (e.kind === 'tx-error') console.log(`   [ws]      ! tx-err   ${e.message}`);
    },
  });

  const { port, host } = await server.listening();
  const url = `ws://${host}:${port}`;
  console.log(`Trystero WS demo — ${def.name} on ${url}`);
  console.log();

  const playerIds = ['Alice', 'Bob', 'Carla', 'Dieter'];
  const clients = playerIds.map(
    (playerId) =>
      new WsClient({
        url,
        playerId,
        def,
        bot: BOTS.tactician!,
      }),
  );

  let spectator: WsClient | null = null;
  let spectatorStateUpdates = 0;
  if (spectate) {
    spectator = new WsClient({
      url,
      playerId: 'Oedipa',
      def,
      onMessage: (msg) => {
        if (msg.kind === 'state' && msg.view?.kind === 'spectator') {
          spectatorStateUpdates++;
        }
      },
    });
    await spectator.open();
    spectator.spectate();
  }

  // Open all four sockets, then send `join` on each (the server only deals
  // hand 1 once seat 4 binds).
  await Promise.all(clients.map((c) => c.open()));
  for (const c of clients) c.join();

  // Wait for matchOver. Give it ample budget for Strategist-style searches
  // (though tacticians are fast).
  const timer = setTimeout(() => {
    console.error('TIMEOUT: match did not conclude within 60s');
    process.exit(3);
  }, 60_000);
  await Promise.all(clients.map((c) => c.done$()));
  clearTimeout(timer);

  console.log();
  console.log('Match result:');
  const match = server.inner().getMatch();
  const winners = new Set(match.winners ?? []);
  match.cumulativeScores.forEach((s, i) => {
    const star = winners.has(i as 0 | 1 | 2 | 3) ? ' *' : '';
    console.log(`  ${playerIds[i]!.padEnd(10)} ${String(s).padStart(4)}${star}`);
  });
  if (spectator) {
    console.log();
    console.log(`Spectator received ${spectatorStateUpdates} state updates.`);
    spectator.close();
  }

  // Brief grace for sockets to flush close frames.
  await delay(50);
  for (const c of clients) c.close();
  await server.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
