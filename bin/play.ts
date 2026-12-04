// The text seat CLI (src/sim/textSeat.ts): play one seat of any game against
// bots, in plain text, one decision per command — so a person in a terminal or
// an agent with a shell can playtest a game the way a player does.
//
//   npm run play -- new hearts                 # deal a match; you are South (seat 0)
//   npm run play -- new spades --bots=strategist --explain --seed=7
//   npm run play -- 3                          # choose option 3
//   npm run play -- qs                         # or name it: a card, "bid 4", "1nt", "order up"
//   npm run play -- qs 10h ad                  # Hearts passing: name the cards
//   npm run play -- next                       # after a hand is scored, deal the next one
//   npm run play -- show                       # print the table again
//   npm run play -- new euchre -i              # interactive: a prompt loop in this terminal
//
// --bots=<id> or --bots=<west>,<north>,<east> (default tactician). --explain prints the
// Strategist's search share and value for its card plays. The session lives in
// .play/session.json (--state=<file> to change); it holds the full server-side state,
// hidden hands included, so read the prompt, not the file.

import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { GAMES } from '../src/games/index.js';
import { BOTS } from '../src/bots/index.js';
import { prepareBots, type BotStrategy } from '../src/bots/types.js';
import type { SeatIndex, SeatTuple } from '../src/core/types.js';
import { awaitingYou, newSession, nextHand, render, step, type TextSession } from '../src/sim/textSeat.js';

interface SavedPlay {
  readonly session: TextSession;
  readonly explain: boolean;
}

const args = process.argv.slice(2);
const valueOf = (name: string): string | undefined => {
  const a = args.find((x) => x.startsWith(`--${name}=`));
  return a ? a.slice(name.length + 3) : undefined;
};
const words = args.filter((a) => !a.startsWith('--') && a !== '-i');
const statePath = resolve(valueOf('state') ?? '.play/session.json');
const lookup = (id: string): BotStrategy => {
  const bot = BOTS[id];
  if (!bot) throw new Error(`Unknown bot "${id}". Bots: ${Object.keys(BOTS).join(', ')}`);
  return bot;
};
const save = (p: SavedPlay) => {
  mkdirSync(dirname(statePath), { recursive: true });
  writeFileSync(statePath, JSON.stringify(p) + '\n');
};
const load = (): SavedPlay => {
  if (!existsSync(statePath)) {
    console.error('No session yet: start one with `npm run play -- new <game>`.');
    process.exit(2);
  }
  return JSON.parse(readFileSync(statePath, 'utf8')) as SavedPlay;
};
const defOf = (id: string) => {
  const def = GAMES[id as keyof typeof GAMES];
  if (!def) {
    console.error(`Unknown game "${id}". Games: ${Object.keys(GAMES).join(', ')}`);
    process.exit(2);
  }
  return def;
};

/** One command against the saved session; returns false on a rejected input. */
async function run(cmd: readonly string[], current: SavedPlay | null): Promise<SavedPlay | null> {
  if (cmd[0] === 'new') {
    const def = defOf(cmd[1] ?? usage());
    const you = Number(valueOf('seat') ?? 0) as SeatIndex;
    const ids = (valueOf('bots') ?? 'tactician').split(',');
    const others = ids.length === 1 ? [ids[0]!, ids[0]!, ids[0]!] : ids;
    if (others.length !== 3) usage();
    // Bots fill the other seats clockwise from your left; your own seat's bot
    // only ever plays when a partner controls it (Bridge dummy).
    const bots = [0, 1, 2, 3].map((s) => (s === you ? 'tactician' : others[(s - you + 3) % 4]!)) as unknown as SeatTuple<string>;
    await prepareBots(bots.map(lookup), def);
    const explain = args.includes('--explain');
    const target = valueOf('target');
    const session = newSession(
      def,
      { you, bots, seed: Number(valueOf('seed') ?? 1), ...(target ? { targetScore: Number(target) } : {}) },
      lookup,
      explain,
    );
    console.log(render(def, session));
    return { session, explain };
  }
  const saved = current ?? load();
  const def = defOf(saved.session.gameId);
  await prepareBots(saved.session.bots.map(lookup), def);
  if (cmd.length === 0 || cmd[0] === 'show') {
    console.log(render(def, { ...saved.session, events: [] }));
    return saved;
  }
  if (cmd[0] === 'next') {
    if (saved.session.hand.phase.kind !== 'scoring') {
      console.log('The hand is still being played.');
      return saved;
    }
    const session = nextHand(def, saved.session, lookup, saved.explain);
    console.log(render(def, session));
    return { ...saved, session };
  }
  const r = step(def, saved.session, cmd.join(' '), lookup, saved.explain);
  if (!r.ok) {
    console.log(`✗ ${r.error}`);
    return null;
  }
  console.log(render(def, r.session));
  return { ...saved, session: r.session };
}

function usage(): never {
  console.error('Usage: npm run play -- new <game> [--bots=<id>|<w>,<n>,<e>] [--seed=N] [--seat=0-3] [--explain] [-i]');
  console.error('       npm run play -- <option number or name> | next | show');
  process.exit(2);
}

if (args.includes('-i')) {
  let saved = await run(words, null);
  if (!saved) process.exit(1);
  save(saved);
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  for (;;) {
    const def = defOf(saved.session.gameId);
    const over = saved.session.hand.phase.kind === 'scoring' && saved.session.events[0]?.startsWith('Match over');
    if (over) break;
    const line = (await rl.question(awaitingYou(def, saved.session) ? '> ' : '(next) > ')).trim();
    if (line === 'quit' || line === 'q') break;
    const next = await run(line ? line.split(/\s+/) : ['show'], saved);
    if (next) {
      saved = next;
      save(saved);
    }
  }
  rl.close();
} else {
  const saved = await run(words, null);
  if (!saved) process.exit(1);
  save(saved);
}
