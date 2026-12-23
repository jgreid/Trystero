// The blind voice test: which Claude model should speak for the regulars?
//
// Plays real matches of Hearts and Spades with bots in every chair (the same
// engine, the same `handLine` and `matchRequest` the app uses), asks each
// model for the same regular's lines on the same match through the same call
// the Worker makes, and writes two files:
//
//   voices/blind.md   every match, with the answers as Voice A / B / C in an
//                     order shuffled per match. Read this and pick by ear.
//   voices/key.json   which letter was which model, and what each model cost.
//
//   npm run voices                       20 matches, the three priced models
//   npm run voices -- --items=6          fewer
//   npm run voices -- --models=claude-haiku-5-5,claude-sonnet-5-6
//   npm run voices -- --dry              no calls: print the first prompt and the most it could cost
//
// This spends real money: about 65 cents for the default run at the list
// prices in src/wire/regulars.ts (--max-usd stops it, default 2). The key
// comes from the environment only (ANTHROPIC_API_KEY, or an `ant auth login`
// profile): never from a flag, never from a file in the tree. Both output
// files are in .gitignore.

import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { BOTS } from '../src/bots/index.js';
import { PYNCHON_NAMES } from '../src/bots/regulars.js';
import { gameById } from '../src/games/index.js';
import { mulberry32 } from '../src/modules/prng.js';
import { anthropicTalk, type Talk } from '../src/server/claudeTalk.js';
import { playMatch } from '../src/sim/runner.js';
import { handLine, matchRequest } from '../src/ui/data/regularsTalk.js';
import {
  MATCH_REPLY_SCHEMA,
  MODEL_PRICES,
  REGULAR_GAMES,
  characterSheet,
  costMicros,
  matchPrompt,
  parseMatchReply,
  roleOf,
  worstCaseMicros,
  type MatchReply,
  type MatchRequest,
} from '../src/wire/regulars.js';

export interface VoiceItem {
  readonly request: MatchRequest;
}

/** One regular for each of three different roles, the first of each in the pool: the same three every run. */
export function castOfThree(): readonly [string, string, string] {
  const wanted = ['needler', 'host', 'bookkeeper'];
  return wanted.map((id) => PYNCHON_NAMES.find((n) => roleOf(n).id === id) ?? PYNCHON_NAMES[0]) as unknown as readonly [string, string, string];
}

/**
 * `count` finished matches as the app would describe them: a bot in the
 * player's chair, the three regulars in the others (their chairs rotate, so
 * each gets its turn to speak). Every other match the speaker already has a
 * notebook and a last visit, to hear whether a model uses them.
 */
export function voiceItems(count: number, seed = 20261222): readonly VoiceItem[] {
  const cast = castOfThree();
  const items: VoiceItem[] = [];
  for (let i = 0; items.length < count && i < count * 4; i++) {
    const gameId = REGULAR_GAMES[i % REGULAR_GAMES.length]!;
    const def = gameById(gameId)!;
    const tactician = BOTS.tactician!;
    // Half the matches have a beginner in the player's chair, so the Coach has something to correct.
    const chair = Math.floor(i / 2) % 2 === 1 ? BOTS.novice! : tactician;
    const run = playMatch(def, [chair, tactician, tactician, tactician], seed + i * 101, { keepHands: true });
    if (!run.decided) continue;
    const playerNames = ['You', cast[i % 3]!, cast[(i + 1) % 3]!, cast[(i + 2) % 3]!];
    const hands = run.handStates.map((h) => handLine(def, h, playerNames, 0)).filter((l): l is string => l !== null);
    const asked = matchRequest({
      def,
      gameId,
      playerNames,
      seats: ['human', 'tactician', 'tactician', 'tactician'],
      scores: run.scores,
      winners: run.winners,
      hands,
      record: () => ({ wins: 0, losses: 0, ties: 0 }),
      today: '2026-12-22',
    });
    if (asked === null) continue;
    const returning = i % 2 === 1;
    // The record agrees with the story: this match, and for a returning player three earlier ones.
    const you = asked.request.standing.find((s) => s.role === 'you')!;
    const speaker = asked.request.standing.find((s) => s.name === asked.request.regular)!;
    const beat = def.lowScoreWins ? you.score < speaker.score : you.score > speaker.score;
    const record = { wins: (beat ? 1 : 0) + (returning ? 2 : 0), losses: (beat ? 0 : 1) + (returning ? 1 : 0), ties: 0 };
    items.push({
      request: returning
        ? {
            ...asked.request,
            record,
            daysSince: i % 4 === 1 ? 2 : 23,
            notes: [
              `2026-12-${i % 4 === 1 ? '20' : '01'}, ${def.name}: you held the lead from the second hand and never gave it back.`,
              'You lead low from a long suit and wait.',
              'You are one ahead of me and know it.',
            ],
          }
        : { ...asked.request, record },
    });
  }
  return items;
}

const USAGE = 'usage: npm run voices -- [--items=N] [--models=a,b] [--out=dir] [--max-usd=N] [--dry]';

export interface VoiceArgs {
  readonly items: number;
  readonly models: readonly string[];
  readonly out: string;
  readonly maxUsd: number;
  readonly dry: boolean;
}

export function parseVoiceArgs(argv: readonly string[]): VoiceArgs {
  let items = 20;
  let models = Object.keys(MODEL_PRICES);
  let out = 'voices';
  let maxUsd = 2;
  let dry = false;
  for (const arg of argv) {
    const [flag, value = ''] = arg.split('=', 2) as [string, string?];
    if (flag === '--dry') dry = true;
    else if (flag === '--items' && Number.isInteger(Number(value)) && Number(value) >= 1 && Number(value) <= 60) items = Number(value);
    else if (flag === '--models' && value !== '') models = value.split(',');
    else if (flag === '--out' && value !== '') out = value;
    else if (flag === '--max-usd' && Number(value) > 0) maxUsd = Number(value);
    else throw new Error(`${USAGE}\nunknown or malformed argument: ${arg}`);
  }
  const unpriced = models.filter((m) => MODEL_PRICES[m] === undefined);
  if (unpriced.length > 0) throw new Error(`no price for ${unpriced.join(', ')} (src/wire/regulars.ts MODEL_PRICES)`);
  return { items, models, out, maxUsd, dry };
}

const maxTokens = (model: string): number => (model.startsWith('claude-haiku') ? 700 : 2500);
const usd = (micros: number): string => `$${(micros / 1_000_000).toFixed(4)}`;

export interface VoiceRun {
  readonly blind: string;
  readonly key: { readonly matches: readonly Readonly<Record<string, string>>[]; readonly cost: Readonly<Record<string, { readonly usd: number; readonly calls: number; readonly silent: number }>> };
}

function voiceBlock(letter: string, reply: MatchReply | null): string[] {
  if (reply === null) return [`### Voice ${letter}`, '', '_No answer._', ''];
  return [
    `### Voice ${letter}`,
    '',
    `- **Last word:** ${reply.closing}`,
    `- **Greeting, back soon:** ${reply.soon}`,
    `- **Greeting, back after a while:** ${reply.later}`,
    '- **Notebook:**',
    ...reply.notes.map((n) => `  - ${n}`),
    '',
  ];
}

/** Ask every model about every match and lay the answers out blind. `talk` is the Worker's own call unless a test passes another. */
export async function runVoices(args: VoiceArgs, talk: Talk = anthropicTalk, log: (line: string) => void = () => undefined): Promise<VoiceRun> {
  const items = voiceItems(args.items);
  const shuffle = mulberry32(args.items * 7919 + args.models.length);
  const spent = new Map(args.models.map((m) => [m, { micros: 0, calls: 0, silent: 0 }]));
  const total = () => [...spent.values()].reduce((a, s) => a + s.micros, 0);
  const lines: string[] = [
    '# The regulars: a blind voice test',
    '',
    `${items.length} finished matches, each answered by ${args.models.length} models in a shuffled order. Pick the voice you would want at your table for each match; \`key.json\` says which was which.`,
    '',
  ];
  const matches: Record<string, string>[] = [];
  for (const [n, { request }] of items.entries()) {
    const system = characterSheet(request.regular, request.coach === true);
    const user = matchPrompt(request);
    const replies = new Map<string, MatchReply | null>();
    for (const model of args.models) {
      const tally = spent.get(model)!;
      if (total() / 1_000_000 >= args.maxUsd) {
        replies.set(model, null);
        tally.silent++;
        continue;
      }
      try {
        const result = await talk(undefined, { model, system, user, schema: MATCH_REPLY_SCHEMA, maxTokens: maxTokens(model), timeoutMs: 60_000 });
        tally.micros += costMicros(model, result.inputTokens, result.outputTokens) ?? 0;
        tally.calls++;
        const reply = parseMatchReply(result.output);
        if (reply === null) tally.silent++;
        replies.set(model, reply);
      } catch (err) {
        tally.silent++;
        replies.set(model, null);
        log(`match ${n + 1}, ${model}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    const order = [...args.models];
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(shuffle.next() * (i + 1));
      [order[i], order[j]] = [order[j]!, order[i]!];
    }
    const key: Record<string, string> = {};
    lines.push(`## Match ${n + 1}: ${request.regular}${request.coach === true ? ', your Coach,' : ''} at ${request.game === 'hearts' ? 'Hearts' : 'Spades'}`, '', '```', user.split('\n\n')[0]!, '```', '');
    order.forEach((model, i) => {
      const letter = String.fromCharCode(65 + i);
      key[letter] = model;
      lines.push(...voiceBlock(letter, replies.get(model) ?? null));
    });
    matches.push(key);
    log(`match ${n + 1} of ${items.length} done, ${usd(total())} so far`);
  }
  const cost: Record<string, { usd: number; calls: number; silent: number }> = {};
  for (const [model, s] of spent) cost[model] = { usd: s.micros / 1_000_000, calls: s.calls, silent: s.silent };
  return { blind: `${lines.join('\n')}\n`, key: { matches, cost } };
}

async function main(): Promise<void> {
  const args = parseVoiceArgs(process.argv.slice(2));
  if (args.dry) {
    const items = voiceItems(args.items);
    const first = items[0]!.request;
    console.log(characterSheet(first.regular, first.coach === true), '\n\n', matchPrompt(first), '\n');
    for (const model of args.models) {
      const most = items.reduce((a, { request }) => a + (worstCaseMicros(model, characterSheet(request.regular, request.coach === true).length + matchPrompt(request).length, maxTokens(model)) ?? 0), 0);
      console.log(`${model}: ${items.length} calls, at most ${usd(most)}`);
    }
    return;
  }
  const run = await runVoices(args, anthropicTalk, (line) => console.error(line));
  mkdirSync(resolve(args.out), { recursive: true });
  writeFileSync(resolve(args.out, 'blind.md'), run.blind);
  writeFileSync(resolve(args.out, 'key.json'), `${JSON.stringify(run.key, null, 2)}\n`);
  for (const [model, c] of Object.entries(run.key.cost)) console.log(`${model}: ${c.calls} calls, $${c.usd.toFixed(4)}${c.silent > 0 ? `, ${c.silent} without an answer` : ''}`);
  console.log(`\nRead ${args.out}/blind.md and pick; ${args.out}/key.json says which voice was which model.`);
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
