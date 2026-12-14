// Rook: fit the bidder's model (bots/rookBot.ts ROOK_MODEL) to play. For each
// deal every seat in turn is made the bidder at 70 (the others pass); the
// bots take the nest, name trumps and play the hand out, and the counters the
// bidding side took are regressed on the bidder's nine cards as dealt, read
// with the colour the bidder went on to name. Prints the fitted model (paste
// it into rookBot.ts).
//
//   npx tsx bench/rook-calibrate.ts [deals=1500] [bot=tactician] [--rule=rookLow]

import '../src/bots/allBotKits.js';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import type { SeatIndex, StandardSuit } from '../src/core/types.js';
import { isStandardSuit, teamOf } from '../src/core/types.js';
import { rook } from '../src/games/rook.js';
import { BOTS } from '../src/bots/index.js';
import { ROOK_FEATURES, handFeatures } from '../src/bots/rookBot.js';
import { ROOK_PARTNERS, rookHandScores } from '../src/modules/rook.js';
import { mulberry32 } from '../src/modules/prng.js';
import { houseRuleArgs, playOut, standardRngPool, withHouseRules } from '../src/sim/runner.js';

const args = process.argv.slice(2);
const positional = args.filter((a) => !a.startsWith('--'));
const deals = Number(positional[0] ?? 1500);
const bot = BOTS[positional[1] ?? 'tactician'];
if (!bot) throw new Error(`no bot ${positional[1]}`);
const bots = [bot, bot, bot, bot];
const def = withHouseRules(rook, houseRuleArgs(args));

const rows: { x: number[]; y: number }[] = [];
for (let d = 0; d < deals; d++) {
  const dealt = dealHand(def, makeMatch(def), mulberry32(730_000 + d));
  for (const seat of [0, 1, 2, 3] as SeatIndex[]) {
    let st = dealt;
    while (st.phase.kind === 'auction') {
      const who = st.phase.toCall;
      const bid = who === seat && st.phase.standingBid === null;
      const call = bid ? ({ kind: 'bid', level: 70, strain: 'notrump' } as const) : ({ kind: 'pass' } as const);
      try {
        st = applyMove(def, st, { kind: 'call', seat: who, call });
      } catch {
        // The dealer is stuck when the others pass: skip the deals where the wrong seat would be.
        break;
      }
    }
    if (st.phase.kind === 'auction' || st.contract?.declarer !== seat) continue;
    const end = playOut(def, bots, st, standardRngPool(d * 41 + seat * 7));
    const scored = rookHandScores(end);
    const trump = end.trump.suit;
    if (!scored || !isStandardSuit(trump)) continue;
    rows.push({ x: [1, ...handFeatures(dealt.hands[seat], trump as StandardSuit)], y: scored.points[teamOf(ROOK_PARTNERS, seat)] });
  }
}

/** Ordinary least squares by the normal equations. */
function fit(data: readonly { x: number[]; y: number }[]): { beta: number[]; sd: number } {
  const k = data[0]!.x.length;
  const a = Array.from({ length: k }, () => new Array<number>(k + 1).fill(0));
  for (const { x, y } of data) {
    for (let i = 0; i < k; i++) {
      for (let j = 0; j < k; j++) a[i]![j]! += x[i]! * x[j]!;
      a[i]![k]! += x[i]! * y;
    }
  }
  for (let i = 1; i < k; i++) a[i]![i]! += 1e-6;
  for (let c = 0; c < k; c++) {
    let p = c;
    for (let r = c + 1; r < k; r++) if (Math.abs(a[r]![c]!) > Math.abs(a[p]![c]!)) p = r;
    [a[c], a[p]] = [a[p]!, a[c]!];
    for (let r = 0; r < k; r++) {
      if (r === c) continue;
      const f = a[r]![c]! / a[c]![c]!;
      for (let j = c; j <= k; j++) a[r]![j]! -= f * a[c]![j]!;
    }
  }
  const beta = a.map((row, i) => row[k]! / row[i]!);
  const sse = data.reduce((s, { x, y }) => s + (y - x.reduce((t, xi, i) => t + xi * beta[i]!, 0)) ** 2, 0);
  return { beta, sd: Math.sqrt(sse / data.length) };
}

const round = (n: number) => Math.round(n * 10) / 10;
const { beta, sd } = fit(rows);
const mean = round(rows.reduce((s, r) => s + r.y, 0) / rows.length);
console.log(`${rows.length} hands, ${bot.id} play: the bidding side took ${mean} of 120 on average`);
console.log('export const ROOK_MODEL: RookModel = {');
console.log(`  intercept: ${round(beta[0]!)},`);
console.log(`  weights: [${beta.slice(1).map(round).join(', ')}],`);
console.log(`  sd: ${round(sd)},`);
console.log('};');
ROOK_FEATURES.forEach((name, i) => console.log(`  ${name}: ${round(beta[i + 1]!)}`));
// How the estimate tracks play, by decile of the estimate.
const scoredRows = rows.map((r) => ({ est: r.x.reduce((t, xi, i) => t + xi * beta[i]!, 0), y: r.y })).sort((p, q) => p.est - q.est);
const tenth = Math.floor(scoredRows.length / 10);
for (let q = 0; q < 10; q++) {
  const slice = scoredRows.slice(q * tenth, (q + 1) * tenth);
  const avg = (f: (r: { est: number; y: number }) => number) => round(slice.reduce((s, r) => s + f(r), 0) / slice.length);
  console.log(`  decile ${q + 1}: estimated ${avg((r) => r.est)}, took ${avg((r) => r.y)}`);
}
