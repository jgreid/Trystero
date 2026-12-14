// Skat: fit the defenders' Kontra model (bots/skatBot.ts KONTRA_MODEL) from
// play. Whole matches are played by three bots under the standard rules; for
// every suit game and grand, each defender's ten cards (as they stood at the
// first lead) are read back off the tricks, and whether the declarer lost is
// regressed (logistic) on what that defender could see: trumps held, the
// jacks' weight, the trump ace and ten, side aces and tens, whether the game
// is played from the hand, and how high the bidding went. Prints the model
// as TypeScript and, for a few thresholds, how often a Kontra said at that
// confidence would have been right.
//
//   npx tsx bench/skat-kontra.ts [matches=600] [bot=tactician]

import '../src/bots/allBotKits.js';
import type { Card, SeatIndex } from '../src/core/types.js';
import { skat } from '../src/games/skat.js';
import { BOTS } from '../src/bots/index.js';
import { kontraFeatures } from '../src/bots/skatBot.js';
import { skatResult } from '../src/modules/skat.js';
import { playMatch } from '../src/sim/runner.js';

const matches = Number(process.argv[2] ?? 600);
const bot = BOTS[process.argv[3] ?? 'tactician'];
if (!bot) throw new Error(`no bot ${process.argv[3]}`);

type Row = { x: number[]; y: number };
const rows: Record<'suit' | 'grand', Row[]> = { suit: [], grand: [] };

for (let m = 0; m < matches; m++) {
  const run = playMatch(skat, [bot, bot, bot, bot], 51_000 + m, { keepHands: true, dealSeed: (s, h) => s * 1009 + h });
  for (const h of run.handStates) {
    const r = skatResult(h);
    if (!r || r.declaration.game === 'null') continue;
    const game = r.declaration.game;
    for (const seat of [0, 1, 2] as SeatIndex[]) {
      if (seat === r.declarer) continue;
      const cards: Card[] = [...h.hands[seat], ...h.completedTricks.flatMap((t) => t.plays.filter((p) => p.seat === seat).map((p) => p.card))];
      rows[game === 'grand' ? 'grand' : 'suit'].push({ x: kontraFeatures(cards, game, r.declaration.hand === true, r.bid), y: r.won ? 0 : 1 });
    }
  }
}

/** Logistic regression by gradient ascent on standardized features, with a light ridge (as bench/skat-calibrate.ts). */
function fit(data: readonly Row[]): { intercept: number; weights: number[]; rate: number; logLoss: number } {
  const k = data[0]!.x.length;
  const mean = Array.from({ length: k }, (_, j) => data.reduce((s, r) => s + r.x[j]!, 0) / data.length);
  const sd = Array.from({ length: k }, (_, j) => Math.sqrt(data.reduce((s, r) => s + (r.x[j]! - mean[j]!) ** 2, 0) / data.length) || 1);
  const z = data.map((r) => r.x.map((v, j) => (v - mean[j]!) / sd[j]!));
  let b = 0;
  const w = new Array<number>(k).fill(0);
  for (let it = 0; it < 600; it++) {
    let gb = 0;
    const gw = new Array<number>(k).fill(0);
    data.forEach((r, i) => {
      const p = 1 / (1 + Math.exp(-(b + w.reduce((s, wj, j) => s + wj * z[i]![j]!, 0))));
      const e = r.y - p;
      gb += e;
      for (let j = 0; j < k; j++) gw[j]! += e * z[i]![j]!;
    });
    b += (0.5 * gb) / data.length;
    for (let j = 0; j < k; j++) w[j] = w[j]! + 0.5 * (gw[j]! / data.length - 0.001 * w[j]!);
  }
  const weights = w.map((wj, j) => wj / sd[j]!);
  const intercept = b - weights.reduce((s, wj, j) => s + wj * mean[j]!, 0);
  let loss = 0;
  for (const r of data) {
    const p = 1 / (1 + Math.exp(-(intercept + weights.reduce((s, wj, j) => s + wj * r.x[j]!, 0))));
    loss -= r.y ? Math.log(p) : Math.log(1 - p);
  }
  return { intercept, weights, rate: data.reduce((s, r) => s + r.y, 0) / data.length, logLoss: loss / data.length };
}

const round = (n: number): number => Math.round(n * 1000) / 1000;
console.log(`// ${matches} matches, ${bot.id} in every chair`);
console.log('export const KONTRA_MODEL: KontraModel = {');
for (const key of ['suit', 'grand'] as const) {
  const f = fit(rows[key]);
  console.log(`  // ${rows[key].length} defender hands, the declarer lost ${(f.rate * 100).toFixed(1)}%, log loss ${f.logLoss.toFixed(3)}`);
  console.log(`  ${key}: { intercept: ${round(f.intercept)}, weights: [${f.weights.map(round).join(', ')}] },`);
  for (const at of [0.35, 0.4, 0.45, 0.5, 0.6]) {
    const said = rows[key].filter((r) => 1 / (1 + Math.exp(-(f.intercept + f.weights.reduce((s, wj, j) => s + wj * r.x[j]!, 0)))) >= at);
    const right = said.filter((r) => r.y === 1).length;
    console.log(`  //   at ${at}: said on ${((said.length / rows[key].length) * 100).toFixed(1)}% of hands, right ${said.length ? ((right / said.length) * 100).toFixed(1) : '—'}%`);
  }
}
console.log('};');
