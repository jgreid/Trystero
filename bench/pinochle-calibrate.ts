// Pinochle: fit the bidder's model (bots/pinochleBot.ts PINOCHLE_MODEL) to
// play. For each deal every seat in turn is made the bidder at 250 (the
// others pass) and names the suit the current model likes best; the bots
// exchange, meld and play the hand out, and what the bidding side scored
// (its meld plus its trick points) is regressed on the bidder's hand as it
// was dealt. Prints the fitted model (paste it into pinochleBot.ts and run
// again: the suit named is chosen by the model being fitted).
//
//   npx tsx bench/pinochle-calibrate.ts [deals=1500] [bot=tactician] [--no-pass]

import '../src/bots/allBotKits.js';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import type { SeatIndex } from '../src/core/types.js';
import { teamOf } from '../src/core/types.js';
import { pinochle } from '../src/games/pinochle.js';
import { BOTS } from '../src/bots/index.js';
import { PINOCHLE_MODEL, PINOCHLE_MODEL_NO_PASS, bestTrump, handFeatures } from '../src/bots/pinochleBot.js';
import { NO_PASSING, PINOCHLE_PARTNERS, pinochleHandScores } from '../src/modules/pinochle.js';
import { mulberry32 } from '../src/modules/prng.js';
import { playOut, standardRngPool, withHouseRules } from '../src/sim/runner.js';

const args = process.argv.slice(2);
const noPass = args.includes('--no-pass');
const positional = args.filter((a) => !a.startsWith('--'));
const deals = Number(positional[0] ?? 1500);
const bot = BOTS[positional[1] ?? 'tactician'];
if (!bot) throw new Error(`no bot ${positional[1]}`);
const bots = [bot, bot, bot, bot];
const def = noPass ? withHouseRules(pinochle, { [NO_PASSING]: true }) : pinochle;
const model = noPass ? PINOCHLE_MODEL_NO_PASS : PINOCHLE_MODEL;

const rows: { x: number[]; y: number; meld: number; tricks: number }[] = [];
for (let d = 0; d < deals; d++) {
  const dealt = dealHand(def, makeMatch(def), mulberry32(480_000 + d));
  for (const seat of [0, 1, 2, 3] as SeatIndex[]) {
    let st = dealt;
    while (st.phase.kind === 'auction') {
      const who = st.phase.toCall;
      const bid = who === seat && st.phase.standingBid === null;
      // The dealer is stuck when the others pass: skip the deals where the wrong seat would be.
      const call = bid ? ({ kind: 'bid', level: 250, strain: 'notrump' } as const) : ({ kind: 'pass' } as const);
      try {
        st = applyMove(def, st, { kind: 'call', seat: who, call });
      } catch {
        break;
      }
    }
    if (st.phase.kind === 'auction' || st.contract?.declarer !== seat) continue;
    const hand = dealt.hands[seat];
    const { suit } = bestTrump(hand, model);
    const end = playOut(def, bots, st, standardRngPool(d * 41 + seat * 7));
    const scored = pinochleHandScores(end);
    if (!scored || scored.unplayed) continue;
    const side = teamOf(PINOCHLE_PARTNERS, seat);
    rows.push({ x: [1, ...handFeatures(hand, suit)], y: scored.meld[side] + scored.tricks[side], meld: scored.meld[side], tricks: scored.tricks[side] });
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
const { beta } = fit(rows);
const mean = (f: (r: (typeof rows)[number]) => number) => round(rows.reduce((s, r) => s + f(r), 0) / rows.length);
// The result is skewed (a rare double pinochle or aces around in partner's
// hand), so the bid is taken from the middle and the lower side: the
// intercept is moved to the median, and `sd` is the gap from the median down
// to the 16th percentile, a one-sided spread.
const residuals = rows.map((r) => r.y - r.x.reduce((t, xi, i) => t + xi * beta[i]!, 0)).sort((x, y) => x - y);
const at = (q: number) => residuals[Math.floor(q * (residuals.length - 1))]!;
console.log(`${rows.length} hands (${noPass ? 'no passing' : 'with the exchange'}), ${bot.id} play`);
console.log(`bidding side: meld ${mean((r) => r.meld)}, trick points ${mean((r) => r.tricks)}, total ${mean((r) => r.y)}`);
console.log(`residual percentiles: 16th ${round(at(0.16))}, 30th ${round(at(0.3))}, median ${round(at(0.5))}, 84th ${round(at(0.84))}`);
console.log(`export const ${noPass ? 'PINOCHLE_MODEL_NO_PASS' : 'PINOCHLE_MODEL'}: PinochleModel = {`);
console.log(`  intercept: ${round(beta[0]! + at(0.5))},`);
console.log(`  weights: [${beta.slice(1).map(round).join(', ')}],`);
console.log(`  sd: ${round(at(0.5) - at(0.16))},`);
console.log('};');
// How the estimate tracks play, by decile of the estimate.
const scoredRows = rows.map((r) => ({ est: r.x.reduce((t, xi, i) => t + xi * beta[i]!, 0), y: r.y })).sort((a, b) => a.est - b.est);
const tenth = Math.floor(scoredRows.length / 10);
for (let q = 0; q < 10; q++) {
  const slice = scoredRows.slice(q * tenth, (q + 1) * tenth);
  const avg = (f: (r: { est: number; y: number }) => number) => round(slice.reduce((s, r) => s + f(r), 0) / slice.length);
  console.log(`  decile ${q + 1}: estimated ${avg((r) => r.est)}, scored ${avg((r) => r.y)}`);
}
