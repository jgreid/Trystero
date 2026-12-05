// Five Hundred: fit the bidder's trick model (bots/fiveHundredModel.ts) from
// play. For each deal, every seat in turn declares every strain at 6 (the
// others pass), the bots take the kitty and play it out, and the side's
// tricks are regressed on the declarer's and the partner's hand features
// (bots/fiveHundredBidder.ts handFeatures). Prints the model as TypeScript.
//
//   npx tsx bench/five-hundred-calibrate.ts [deals=2000] [bot=tactician]

// Bots decide synchronously here: install every game's bot kit up front.
import '../src/bots/allBotKits.js';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import type { SeatIndex } from '../src/core/types.js';
import { partnerOf } from '../src/core/types.js';
import { fiveHundred } from '../src/games/fiveHundred.js';
import { BOTS } from '../src/bots/index.js';
import { handFeatures } from '../src/bots/fiveHundredBidder.js';
import { FIVE_HUNDRED_STRAINS } from '../src/modules/fiveHundred.js';
import { mulberry32 } from '../src/modules/prng.js';
import { playOut, standardRngPool } from '../src/sim/runner.js';

const deals = Number(process.argv[2] ?? 2000);
const bot = BOTS[process.argv[3] ?? 'tactician'];
if (!bot) throw new Error(`no bot ${process.argv[3]}`);
const bots = [bot, bot, bot, bot];

type Row = { x: number[]; y: number };
const rows: Record<'suit' | 'notrump', Row[]> = { suit: [], notrump: [] };

for (let d = 0; d < deals; d++) {
  const dealt = dealHand(fiveHundred, makeMatch(fiveHundred), mulberry32(500_000 + d));
  for (const seat of [0, 1, 2, 3] as SeatIndex[]) {
    for (const strain of FIVE_HUNDRED_STRAINS) {
      let st = dealt;
      while (st.phase.kind === 'auction') {
        const who = st.phase.toCall;
        const bid = who === seat && st.phase.standingBid === null;
        st = applyMove(fiveHundred, st, { kind: 'call', seat: who, call: bid ? { kind: 'bid', level: 6, strain } : { kind: 'pass' } });
      }
      const end = playOut(fiveHundred, bots, st, standardRngPool(d * 41 + seat * 7));
      const tricks = Math.floor(end.wonCards[seat].length / 4) + Math.floor(end.wonCards[partnerOf(seat)].length / 4);
      const x = [1, ...handFeatures(dealt.hands[seat], strain), ...handFeatures(dealt.hands[partnerOf(seat)], strain)];
      rows[strain === 'notrump' ? 'notrump' : 'suit'].push({ x, y: tricks });
    }
  }
}

/** Ordinary least squares by the normal equations (a small ridge keeps rare features sane). */
function fit(data: readonly Row[]): { beta: number[]; sd: number } {
  const k = data[0]!.x.length;
  const a = Array.from({ length: k }, () => new Array<number>(k + 1).fill(0));
  for (const { x, y } of data) {
    for (let i = 0; i < k; i++) {
      for (let j = 0; j < k; j++) a[i]![j]! += x[i]! * x[j]!;
      a[i]![k]! += x[i]! * y;
    }
  }
  for (let i = 1; i < k; i++) a[i]![i]! += 1;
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

const round = (n: number) => Math.round(n * 1000) / 1000;
for (const kind of ['suit', 'notrump'] as const) {
  const data = rows[kind];
  const { beta, sd } = fit(data);
  const n = (beta.length - 1) / 2;
  // The spread with partner's hand unknown: the same fit on the declarer's features alone.
  const alone = fit(data.map(({ x, y }) => ({ x: x.slice(0, 1 + n), y }))).sd;
  const mean = (off: number) => Array.from({ length: n }, (_, i) => round(data.reduce((s, r) => s + r.x[off + i]!, 0) / data.length));
  console.log(`// ${kind}: ${data.length} hands, residual sd ${sd.toFixed(3)}`);
  console.log(
    JSON.stringify({
      intercept: round(beta[0]!),
      declarer: beta.slice(1, 1 + n).map(round),
      partner: beta.slice(1 + n).map(round),
      sd: round(sd),
      partnerSd: round(alone),
      meanFeatures: mean(1),
    }),
  );
}
