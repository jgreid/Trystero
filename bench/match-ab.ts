// Match-level A/B: one candidate bot against a table of baseline bots, the
// candidate's seat rotating, counted in MATCHES won. The Arena compares hand
// scores, which say nothing in a game decided by elimination (Knockout Whist)
// and little where the match is a race (Diminishing Whist); this plays whole
// matches. A fair candidate wins 1 match in `seats` (a partnership game seats
// the candidate's bot at both chairs of one side: 1 in 2).
//
//   npx tsx bench/match-ab.ts knockoutWhist --candidate=forecaster --baseline=tactician --matches=400 [--seed=1]
//   npx tsx bench/match-ab.ts fiveHundred --candidate=tactician --blind --matches=2000

import { GAMES } from '../src/games/index.js';
import { BOTS } from '../src/bots/index.js';
import { prepareBots, type BotContext, type BotStrategy } from '../src/bots/types.js';
import { playingSeats, teamOf, type HandState } from '../src/core/types.js';
import { playMatch } from '../src/sim/runner.js';

/** `bot`, deciding from a hand with the match scores taken off. */
function unseeing(bot: BotStrategy): BotStrategy {
  const hide = (ctx: BotContext): BotContext => ({ ...ctx, state: { ...ctx.state, standing: undefined } as unknown as HandState });
  const wrap = <R>(f: ((ctx: BotContext) => R) | undefined): ((ctx: BotContext) => R) | undefined => (f ? (ctx) => f(hide(ctx)) : undefined);
  const out: Record<string, unknown> = { ...bot, id: `${bot.id}:blind` };
  for (const k of ['chooseCard', 'chooseBid', 'choosePass', 'chooseDiscard', 'chooseCall', 'chooseTrumpCall'] as const) {
    const f = wrap(bot[k] as ((ctx: BotContext) => unknown) | undefined);
    if (f) out[k] = f;
  }
  return out as unknown as BotStrategy;
}

const args = process.argv.slice(2);
const opt = (name: string, fallback: string): string => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const def = GAMES[args[0] as keyof typeof GAMES];
const candidate = BOTS[opt('candidate', 'forecaster')];
// `--blind`: the baseline is the candidate bot not shown the match scores (the hand's `standing`):
// what a bot's match sense is worth, where its game stamps the scores on the hand.
const blind = args.includes('--blind');
const named = BOTS[opt('baseline', 'tactician')];
const baseline = blind && candidate ? unseeing(candidate) : named;
if (!def || !candidate || !baseline) {
  console.error('Usage: tsx bench/match-ab.ts <game> --candidate=<bot> --baseline=<bot> [--matches=400] [--seed=1]');
  process.exit(2);
}
const matches = Number(opt('matches', '400'));
const seed = Number(opt('seed', '1'));
await prepareBots([candidate, baseline], def);

const seats = playingSeats(def);
const sides = def.partnerships ? 2 : seats.length;
let won = 0;
let played = 0;
for (let m = 0; m < matches; m++) {
  const at = seats[m % seats.length]!;
  const mine = (s: number): boolean => (def.partnerships ? teamOf(def.partnerships, s as 0) === teamOf(def.partnerships, at) : s === at);
  const bots = [0, 1, 2, 3].map((s) => (mine(s) ? candidate : baseline));
  // Independent deals per match (playMatch's default seeds overlap between matches).
  const run = playMatch(def, bots, seed * 100_003 + m * 1009, { dealSeed: (s, h) => s * 31 + h * 7919 });
  const winners = run.match.winners ?? [];
  if (winners.length === 0) continue;
  played++;
  // A shared win counts as a share.
  if (winners.some((w) => mine(w))) won += def.partnerships ? 1 : 1 / winners.length;
}
const p = won / played;
const fair = 1 / sides;
const half = 1.96 * Math.sqrt((p * (1 - p)) / played);
console.log(
  `${def.id}: ${candidate.id} against ${baseline.id}: won ${(100 * p).toFixed(1)} % ± ${(100 * half).toFixed(1)} of ${played} matches (even = ${(100 * fair).toFixed(0)} %)`,
);
