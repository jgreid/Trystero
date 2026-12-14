// Skat: what a table of bots does with the game. Plays whole matches and
// prints how often a hand is thrown in, who declares what, how often the
// declarer wins, and what the games come to.
//
//   npx tsx bench/skat-stats.ts [matches=200] [bot=tactician] [--rule=ramsch] [--rule=tournamentScoring] [--rule=kontra]

import '../src/bots/allBotKits.js';
import { skat } from '../src/games/skat.js';
import { BOTS } from '../src/bots/index.js';
import { declarationName } from '../src/modules/declaration.js';
import { skatResult } from '../src/modules/skat.js';
import { houseRuleArgs, playMatch } from '../src/sim/runner.js';

const args = process.argv.slice(2);
const nums = args.filter((a) => !a.startsWith('--'));
const matches = Number(nums[0] ?? 200);
const bot = BOTS[nums[1] ?? 'tactician'];
if (!bot) throw new Error(`no bot ${nums[1]}`);
const houseRules = houseRuleArgs(args);

let hands = 0;
let thrownIn = 0;
let games = 0;
let won = 0;
let overbid = 0;
let valueSum = 0;
let bidSum = 0;
let pointsSum = 0;
let schneider = 0;
const kontra = { said: 0, right: 0, re: 0, reRight: 0 };
const byGame = new Map<string, { n: number; won: number }>();
const byPosition = [0, 0, 0];
const wins = [0, 0, 0];
const started = Date.now();
for (let m = 0; m < matches; m++) {
  const run = playMatch(skat, [bot, bot, bot, bot], 9000 + m, { keepHands: true, houseRules, dealSeed: (s, h) => s * 1009 + h });
  for (const w of run.winners) wins[w]! += 1 / run.winners.length;
  for (const h of run.handStates) {
    hands++;
    const r = skatResult(h);
    if (!r) {
      thrownIn++;
      continue;
    }
    games++;
    if (r.won) won++;
    if (r.overbid) overbid++;
    if (r.kontra > 1) {
      kontra.said++;
      if (!r.won) kontra.right++;
    }
    if (r.kontra === 4) {
      kontra.re++;
      if (r.won) kontra.reRight++;
    }
    if (r.schneider && r.declaration.game !== 'null') schneider++;
    valueSum += r.value;
    bidSum += r.bid;
    if (r.declaration.game !== 'null') pointsSum += r.points;
    const key = declarationName(r.declaration).replace(/^(Clubs|Spades|Hearts|Diamonds)/, 'Suit');
    const g = byGame.get(key) ?? { n: 0, won: 0 };
    g.n++;
    if (r.won) g.won++;
    byGame.set(key, g);
    byPosition[(r.declarer - h.dealer + 3) % 3]!++;
  }
}
const pct = (a: number, b: number): string => `${((100 * a) / Math.max(1, b)).toFixed(1)}%`;
console.log(`${matches} matches, ${hands} hands, ${bot.id} in every chair, ${((Date.now() - started) / 1000).toFixed(1)} s`);
console.log(`no declarer (thrown in or Ramsch): ${pct(thrownIn, hands)}`);
console.log(`declarer won: ${pct(won, games)}   overbid: ${pct(overbid, games)}   schneider either way: ${pct(schneider, games)}`);
console.log(`mean bid ${(bidSum / games).toFixed(1)}, mean game value ${(valueSum / games).toFixed(1)}, mean declarer points ${(pointsSum / games).toFixed(1)}`);
console.log(`declarer was rearhand ${pct(byPosition[0]!, games)}, forehand ${pct(byPosition[1]!, games)}, middlehand ${pct(byPosition[2]!, games)}`);
if (kontra.said > 0) console.log(`Kontra said in ${kontra.said} of ${games} games (${pct(kontra.said, games)}), the declarer then lost ${kontra.right} (${pct(kontra.right, kontra.said)}); Re answered ${kontra.re} times, won ${kontra.reRight}`);
for (const [k, g] of [...byGame.entries()].sort((a, b) => b[1].n - a[1].n)) console.log(`  ${k.padEnd(34)} ${pct(g.n, games).padStart(6)} of games, won ${pct(g.won, g.n)}`);
console.log(`match wins by seat: ${wins.map((w) => pct(w, matches)).join(' / ')}`);
