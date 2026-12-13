// What playing to the match score changes at a Hearts table, seen from the table.
//
// `bench/reward-ab.ts hearts --reward=hand` asks whether the match sense wins
// more matches for one chair. This asks what a player would notice: a table of
// four experts plays whole matches, once as shipped and once valuing each hand
// alone (`--blind`), on the same deals, and the bench reads off
//   - how often the seat that is winning the match takes the queen of spades
//     (one hand in four at a table that does not care who it lands on),
//   - the points a hand the leader takes against the other seats' mean,
//   - how long a match runs and how close it finishes.
// A hand counts when one seat leads the match by `--lead` points or more.
//
//   npx tsx bench/match-sense.ts [--blind] [--aim=N] [--matches=80] [--seed=1] [--lead=10] [--bot=forecaster]

import { hearts } from '../src/games/index.js';
import { BOTS } from '../src/bots/index.js';
import { prepareBots, withTemperament, type BotContext, type BotStrategy } from '../src/bots/types.js';
import type { GameDef, HandState } from '../src/core/types.js';
import { playMatch } from '../src/sim/runner.js';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string): string => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const def = hearts;
const base = BOTS[opt('bot', 'forecaster')]!;
const blind = args.includes('--blind');
const aim = opt('aim', '');
const matches = Number(opt('matches', '80'));
const seed = Number(opt('seed', '1'));
const lead = Number(opt('lead', '10'));
await prepareBots([base], def);

const shipped = def.botHints.seatReward!;
const unseeing: GameDef = { ...def, botHints: { ...def.botHints, seatReward: (state, seat) => shipped({ ...state, standing: undefined } as unknown as HandState, seat) } };
const as = (d: GameDef): BotStrategy => {
  const wrap = <R>(f: ((ctx: BotContext) => R) | undefined): ((ctx: BotContext) => R) | undefined => (f ? (ctx) => f({ ...ctx, def: d }) : undefined);
  return { ...base, chooseCard: (ctx) => base.chooseCard({ ...ctx, def: d }), ...(base.choosePass ? { choosePass: wrap(base.choosePass)! } : {}) };
};
let bot = blind ? as(unseeing) : base;
if (aim !== '') bot = withTemperament(bot, { aim: Number(aim) });

let counted = 0;
let queenOnLeader = 0;
let queens = 0;
let leaderPts = 0;
let otherPts = 0;
let hands = 0;
let done = 0;
let margin = 0;
let leaderWon = 0;
let hadLeader = 0;
for (let m = 0; m < matches; m++) {
  const run = playMatch(def, [bot, bot, bot, bot], seed * 100_003 + m * 1009, { dealSeed: (s, h) => s * 31 + h * 7919, keepHands: true });
  let lastLeader = -1;
  for (const final of run.handStates) {
    if (final.phase.kind !== 'scoring' || !final.standing) continue;
    hands++;
    const before = final.standing.scores.slice(0, 4);
    const low = Math.min(...before);
    const next = Math.min(...before.filter((_, s) => s !== before.indexOf(low)));
    const leader = next - low >= lead ? before.indexOf(low) : -1;
    lastLeader = leader;
    if (leader < 0) continue;
    const pts = final.phase.result.handScores.slice(0, 4);
    if (pts.filter((p) => p === 26).length === 3) continue; // a moon: the queen's taker gave it away
    counted++;
    const taker = pts.findIndex((p) => p >= 13);
    if (taker >= 0) {
      queens++;
      if (taker === leader) queenOnLeader++;
    }
    leaderPts += pts[leader]!;
    otherPts += (pts.reduce((a, b) => a + b, 0) - pts[leader]!) / 3;
  }
  const winners = run.match.winners ?? [];
  if (winners.length === 0) continue;
  done++;
  const totals = [...run.match.cumulativeScores.slice(0, 4)].sort((a, b) => a - b);
  margin += totals[1]! - totals[0]!;
  if (lastLeader >= 0) {
    hadLeader++;
    if (winners.includes(lastLeader as 0)) leaderWon++;
  }
}
console.log(
  `RAW ${JSON.stringify({ blind, aim, matches: done, hands, counted, queens, queenOnLeader, leaderPts, otherPts, margin, hadLeader, leaderWon })}`,
);
const p = queenOnLeader / queens;
console.log(
  `hearts, four ${base.id}s ${blind ? 'valuing each hand alone' : 'as shipped'}${aim === '' ? '' : ` with aim ${aim}`}: ${done} matches, ${(hands / done).toFixed(1)} hands a match; ` +
    `with a seat ${lead}+ ahead (${counted} hands) the queen went to that seat ${(100 * p).toFixed(1)} % ± ${(196 * Math.sqrt((p * (1 - p)) / queens)).toFixed(1)} of the time, ` +
    `it took ${(leaderPts / counted).toFixed(2)} points a hand to the others' ${(otherPts / counted).toFixed(2)}; the winner finished ${(margin / done).toFixed(1)} clear of second; ` +
    `the seat ahead going into the last hand won ${leaderWon} of ${hadLeader}`,
);
