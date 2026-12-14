// Skat: fit the bots' hand model (bots/skatBot.ts SKAT_MODEL) from play.
// For each deal every seat in turn is made the declarer at 18 (the others
// pass), picks up the skat, and plays in turn its best suit, its second
// suit, a grand and a null, each with the two cards the current model lays
// away for that game. The bots play the hand out, and whether the declarer
// won is regressed (logistic) on the features of the ten cards kept. Prints
// the model as TypeScript. Run it again after pasting the result in: the
// discards follow the model, so the second pass fits what the bots now do.
//
//   npx tsx bench/skat-calibrate.ts [deals=1500] [bot=tactician]

// Bots decide synchronously here: install every game's bot kit up front.
import '../src/bots/allBotKits.js';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import type { Card, Declaration, HandState, SeatIndex } from '../src/core/types.js';
import { skat } from '../src/games/skat.js';
import { BOTS } from '../src/bots/index.js';
import { nullFeatures, skatPlans, trumpGameFeatures } from '../src/bots/skatBot.js';
import { forehandOf, skatAuction, skatPointsIn, skatResult } from '../src/modules/skat.js';
import { mulberry32 } from '../src/modules/prng.js';
import { playOut, standardRngPool } from '../src/sim/runner.js';

const deals = Number(process.argv[2] ?? 1500);
const bot = BOTS[process.argv[3] ?? 'tactician'];
if (!bot) throw new Error(`no bot ${process.argv[3]}`);
const bots = [bot, bot, bot, bot];

type Row = { x: number[]; y: number };
const rows: Record<'suit' | 'grand' | 'nullGame', Row[]> = { suit: [], grand: [], nullGame: [] };

/** Run the bidding so that `seat` plays at 18 and the others pass. */
function declareAt18(dealt: HandState, seat: SeatIndex): HandState {
  let st = dealt;
  while (st.phase.kind === 'auction') {
    const who = st.phase.toCall;
    const a = skatAuction(st.phase.calls, st.phase.calls[0]?.seat ?? who);
    const bid = who === seat ? (a.role === 'answer' ? a.standing : 18) : 0;
    st = applyMove(skat, st, { kind: 'call', seat: who, call: bid > 0 ? { kind: 'bid', level: bid, strain: 'notrump' } : { kind: 'pass' } });
  }
  return st;
}

for (let d = 0; d < deals; d++) {
  const dealt = dealHand(skat, makeMatch(skat), mulberry32(320_000 + d));
  for (const seat of [0, 1, 2] as SeatIndex[]) {
    const forehand = seat === forehandOf(dealt.dealer);
    const won18 = declareAt18(dealt, seat);
    if (won18.phase.kind !== 'trumpSelection') continue;
    const taken = applyMove(skat, won18, { kind: 'trumpCall', seat, call: { kind: 'takeKitty' } });
    const twelve = taken.hands[seat];
    const plans = skatPlans(twelve, 0, forehand);
    const suits = plans.filter((p) => p.declaration.game !== 'grand' && p.declaration.game !== 'null').sort((a, b) => b.chance - a.chance);
    const pick = [suits[0]!, suits[1]!, plans.find((p) => p.declaration.game === 'grand')!, plans.find((p) => p.declaration.game === 'null' && !p.declaration.ouvert)!];
    pick.forEach((plan, k) => {
      let st = taken;
      for (const card of plan.discard) st = applyMove(skat, st, { kind: 'trumpCall', seat, call: { kind: 'discard', card } });
      const declaration: Declaration = { game: plan.declaration.game };
      st = applyMove(skat, st, { kind: 'trumpCall', seat, call: { kind: 'declare', declaration } });
      const kept: readonly Card[] = st.hands[seat];
      const end = playOut(skat, bots, st, standardRngPool(d * 41 + seat * 7 + k));
      const r = skatResult(end)!;
      const game = declaration.game;
      if (game === 'null') rows.nullGame.push({ x: nullFeatures(kept, forehand), y: r.tricks === 0 ? 1 : 0 });
      else rows[game === 'grand' ? 'grand' : 'suit'].push({ x: trumpGameFeatures(kept, game, skatPointsIn(plan.discard), forehand), y: r.points >= 61 ? 1 : 0 });
    });
  }
}

/** Logistic regression by gradient ascent on standardized features, with a light ridge. */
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
console.log(`// ${deals} deals, ${bot.id} in every chair`);
console.log('export const SKAT_MODEL: SkatModel = {');
for (const key of ['suit', 'grand', 'nullGame'] as const) {
  const f = fit(rows[key]);
  console.log(`  // ${rows[key].length} games, ${(f.rate * 100).toFixed(1)}% won, log loss ${f.logLoss.toFixed(3)}`);
  console.log(`  ${key}: { intercept: ${round(f.intercept)}, weights: [${f.weights.map(round).join(', ')}] },`);
}
console.log('};');
