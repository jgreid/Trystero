// In-process server demo.
//
// Spins up an InProcessServer, connects four bot-driven LocalClients via the
// wire-format message API, and plays one match. Prints message exchange so
// you can see what crosses the trust boundary.
//
// Usage:
//   npm run demo               # whist + tactician bots, full match (verbose tail)
//   npm run demo -- hearts     # other game
//   npm run demo -- whist quiet # no trace; just the result

import { InProcessServer, LocalClient } from '../src/server/index.js';
import { BOTS } from '../src/bots/index.js';
// The full registry (all nine games incl. bridge / bridgeImps) — self-updating.
import { GAMES, gameById } from '../src/games/index.js';
import { mulberry32 } from '../src/modules/prng.js';
import type { TraceEvent } from '../src/server/index.js';
import type {
  ClientMessage,
  PlayerId,
  ServerMessage,
} from '../src/wire/index.js';

const gameId = process.argv[2] ?? 'whist';
const mode = process.argv[3] ?? 'verbose';
const verbose = mode !== 'quiet';

const def = gameById(gameId);
if (!def) {
  console.error(`unknown game: ${gameId}. options: ${Object.keys(GAMES).join(', ')}`);
  process.exit(2);
}

// ─── Trace formatting ──────────────────────────────────────────────────────

function fmtMove(msg: ClientMessage): string {
  if (msg.kind === 'join') return `join (player=${msg.playerId})`;
  if (msg.kind === 'rejoin') return `rejoin (player=${msg.playerId}, lastSV=${msg.lastStateVersion})`;
  if (msg.kind === 'spectate') return `spectate (player=${msg.playerId})`;
  if (msg.kind === 'leave') return `leave (player=${msg.playerId})`;
  if (msg.kind === 'ping') return `ping`;
  if (msg.kind === 'abandon') return `abandon (player=${msg.playerId})`;
  if (msg.kind === 'takeBackRequest') return `take-back request (player=${msg.playerId})`;
  if (msg.kind === 'takeBackAnswer') return `take-back ${msg.accept ? 'accepted' : 'refused'} (player=${msg.playerId})`;
  if (msg.kind === 'sit') return `sit (player=${msg.playerId}, seat=${msg.seat})`;
  if (msg.kind === 'start') return `start (player=${msg.playerId})`;
  const m = msg.move;
  if (m.kind === 'bid') return `bid seat=${m.seat} value=${m.bid}`;
  if (m.kind === 'call') {
    const c = m.call;
    const desc = c.kind === 'bid' ? `${c.level}${c.strain}` : c.kind;
    return `call seat=${m.seat} ${desc}`;
  }
  if (m.kind === 'play') return `play seat=${m.seat} card=${m.card.suit}-${m.card.rank}`;
  if (m.kind === 'trumpCall') return `trumpCall seat=${m.seat} ${m.call.kind}`;
  if (m.kind === 'claim') return `claim seat=${m.seat} task=${m.task}`;
  if (m.kind === 'signal') return `signal seat=${m.seat} ${m.card ? `${m.card.suit}-${m.card.rank}` : 'held'}`;
  if (m.kind === 'challenge') return `challenge seat=${m.seat} target=${m.target} bid=${m.bid}`;
  return `pass seat=${m.seat} count=${m.cards.length}`;
}

function fmtServer(msg: ServerMessage): string {
  if (msg.kind === 'welcome') return `welcome (seat=${msg.seat}, stateVersion=${msg.stateVersion})`;
  if (msg.kind === 'state') return `state (stateVersion=${msg.stateVersion}, phase=${msg.view?.phase.kind ?? 'none'})`;
  if (msg.kind === 'error') return `ERROR ${msg.code}: ${msg.message}`;
  if (msg.kind === 'pong') return `pong`;
  return `matchOver winners=[${msg.winners.join(',')}] scores=[${msg.finalScores.join(',')}]`;
}

function traceLine(event: TraceEvent): string {
  if (event.direction === 'in') return `   client → server :: ${fmtMove(event.msg)}`;
  return `   server → ${event.playerId.padEnd(10)} :: ${fmtServer(event.msg)}`;
}

// ─── Wire it up ────────────────────────────────────────────────────────────

const traceLog: TraceEvent[] = [];
const server = new InProcessServer({
  def,
  rng: mulberry32(2026),
  onTrace: (e) => traceLog.push(e),
});

const playerIds: PlayerId[] = ['Alice', 'Bob', 'Carla', 'Dieter'];
const clients: LocalClient[] = playerIds.map((playerId) =>
  new LocalClient({
    playerId,
    bot: BOTS.tactician!,
    send: (msg) => server.handle(msg),
    rng: mulberry32(playerId.length * 17),
    def,
  }),
);

// Server pushes back through callbacks set on connect. Wire each client's
// `receive` to be called when the server sends to that playerId.
playerIds.forEach((playerId, i) => {
  server.connect(playerId, (msg) => clients[i]!.receive(msg));
});

console.log(`Trystero demo — ${def.name}`);
console.log(`Match target: ${server.getMatch().targetScore} ${def.lowScoreWins ? '(low score wins)' : ''}`);
console.log();

// All four clients join. After the last one joins, server deals and pushes
// initial state, which kicks off the play loop synchronously.
for (const client of clients) client.join();

// Drain any deferred work. Because everything is synchronous, the match
// either completed or ran into a deadlock — but bots are deterministic so
// it should always complete.
if (!server.isOver()) {
  console.error('match did not terminate (probable bug)');
  process.exit(3);
}

// ─── Output ────────────────────────────────────────────────────────────────

if (verbose) {
  // Show the join handshake (first ~12 events), a slice from mid-hand to
  // illustrate steady-state, and the match-end.
  const totalIn = traceLog.filter((e) => e.direction === 'in').length;
  const totalOut = traceLog.filter((e) => e.direction === 'out').length;
  const isInteresting = (e: TraceEvent): boolean =>
    e.direction === 'in' && e.msg.kind !== 'ping' ||
    (e.direction === 'out' &&
      (e.msg.kind === 'welcome' || e.msg.kind === 'error' || e.msg.kind === 'matchOver'));
  const opening = traceLog.slice(0, 12);
  const matchEndIdx = traceLog.findIndex(
    (e) => e.direction === 'out' && e.msg.kind === 'matchOver',
  );
  const closing = matchEndIdx >= 0 ? traceLog.slice(Math.max(0, matchEndIdx - 4), matchEndIdx + 1) : [];

  console.log('Wire-trace (opening handshake):');
  console.log('─'.repeat(72));
  for (const event of opening) console.log(traceLine(event));
  console.log('     …');
  console.log('Wire-trace (match end):');
  for (const event of closing) console.log(traceLine(event));
  console.log('─'.repeat(72));
  console.log();
  console.log(`Highlights (excluding state broadcasts):`);
  for (const event of traceLog.filter(isInteresting)) {
    console.log(traceLine(event));
  }
  console.log();
  console.log(`Volume: ${totalIn} client → server, ${totalOut} server → client (total ${traceLog.length})`);
  console.log();
}

const final = traceLog
  .filter((e) => e.direction === 'out' && e.msg.kind === 'matchOver')
  .map((e) => (e.msg.kind === 'matchOver' ? e.msg : null))
  .find((m) => m !== null);

if (final) {
  console.log('Match result:');
  const winnerSet = new Set<number>(final.winners);
  final.finalScores.forEach((s, i) => {
    const star = winnerSet.has(i) ? ' *' : '';
    console.log(`  ${playerIds[i]!.padEnd(10)} ${String(s).padStart(4)}${star}`);
  });
}
