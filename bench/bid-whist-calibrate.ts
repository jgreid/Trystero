// Bid Whist: fit the bidder's books estimate (bots/bidWhistBot.ts) to play.
// For each deal every seat in turn is made the bidder, once with its best
// trump suit and direction and once at no trump (it bids 3, the others pass),
// the bots play the hand out, and the books the bidding side took are
// regressed on the hand's features. Prints the fitted weights for each (paste
// them into DEFAULT_BID_WHIST and run again: the best suit is chosen by the
// model being fitted) and how the estimate tracks play.
//
//   npx tsx bench/bid-whist-calibrate.ts [deals=1500] [bot=tactician]

import '../src/bots/allBotKits.js';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import type { BidDirection, Call, SeatIndex } from '../src/core/types.js';
import { bidWhist } from '../src/games/bidWhist.js';
import { BOTS } from '../src/bots/index.js';
import { NO_TRUMP_FEATURES, TRUMP_FEATURES, bestNoTrump, bestSuit, handFeatures } from '../src/bots/bidWhistBot.js';
import { bidWhistHandScores } from '../src/modules/bidWhist.js';
import { mulberry32 } from '../src/modules/prng.js';
import { playOut, standardRngPool } from '../src/sim/runner.js';

const deals = Number(process.argv[2] ?? 1500);
const bot = BOTS[process.argv[3] ?? 'tactician'];
if (!bot) throw new Error(`no bot ${process.argv[3]}`);
const bots = [bot, bot, bot, bot];

// Least squares by the normal equations (a dozen features: Gaussian elimination is plenty).
class Fit {
  n = 0;
  private readonly xtx: number[][];
  private readonly xty: number[];
  constructor(private readonly k: number) {
    this.xtx = Array.from({ length: k }, () => new Array<number>(k).fill(0));
    this.xty = new Array<number>(k).fill(0);
  }
  add(x: readonly number[], y: number): void {
    this.n++;
    for (let i = 0; i < this.k; i++) {
      this.xty[i]! += x[i]! * y;
      for (let j = 0; j < this.k; j++) this.xtx[i]![j]! += x[i]! * x[j]!;
    }
  }
  solve(): number[] {
    const k = this.k;
    const a = this.xtx.map((row, i) => [...row, this.xty[i]!]);
    for (let i = 0; i < k; i++) a[i]![i]! += 1e-6; // ridge: a feature that never varies stays solvable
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
    return a.map((row, i) => row[k]! / row[i]!);
  }
}
const fits = { trump: new Fit(TRUMP_FEATURES.length), noTrump: new Fit(NO_TRUMP_FEATURES.length) };
const residual = { trump: [] as { x: readonly number[]; y: number }[], noTrump: [] as { x: readonly number[]; y: number }[] };

for (let d = 0; d < deals; d++) {
  const dealt = dealHand(bidWhist, makeMatch(bidWhist), mulberry32(310_000 + d));
  for (const seat of [0, 1, 2, 3] as SeatIndex[]) {
    const hand = dealt.hands[seat];
    const up = bestSuit(hand, 'up');
    const down = bestSuit(hand, 'down');
    const direction: BidDirection = down.books > up.books ? 'down' : 'up';
    const suit = direction === 'down' ? down.suit : up.suit;
    const nt = bestNoTrump(hand);
    const tries: { kind: 'trump' | 'noTrump'; call: Call; x: readonly number[] }[] = [
      { kind: 'trump', call: { kind: 'bid', level: 3, strain: 'notrump', direction }, x: handFeatures(hand, { direction, suit }) },
      { kind: 'noTrump', call: { kind: 'bid', level: 3, strain: 'notrump' }, x: handFeatures(hand, { direction: nt.direction, suit: null }) },
    ];
    for (const t of tries) {
      let st = dealt;
      while (st.phase.kind === 'auction') {
        const who = st.phase.toCall;
        st = applyMove(bidWhist, st, { kind: 'call', seat: who, call: who === seat ? t.call : { kind: 'pass' } });
      }
      const end = playOut(bidWhist, bots, st, standardRngPool(d * 41 + seat * 7));
      const y = bidWhistHandScores(end)!.books;
      fits[t.kind].add(t.x, y);
      residual[t.kind].push({ x: t.x, y });
    }
  }
}
for (const kind of ['trump', 'noTrump'] as const) {
  const w = fits[kind].solve();
  const names = kind === 'trump' ? TRUMP_FEATURES : NO_TRUMP_FEATURES;
  const pred = (x: readonly number[]) => x.reduce((s, v, i) => s + v * w[i]!, 0);
  const rows = residual[kind];
  const sd = Math.sqrt(rows.reduce((s, r) => s + (r.y - pred(r.x)) ** 2, 0) / rows.length);
  const mean = rows.reduce((s, r) => s + r.y, 0) / rows.length;
  console.log(`${kind}: n=${rows.length}, mean books ${mean.toFixed(2)}, residual sd ${sd.toFixed(2)}`);
  console.log(`  [${w.map((v) => v.toFixed(2)).join(', ')}]`);
  names.forEach((name, i) => console.log(`  ${w[i]!.toFixed(2).padStart(6)}  ${name}`));
  // How the estimate tracks play, by rounded estimate.
  const buckets = new Map<number, { n: number; sum: number }>();
  for (const r of rows) {
    const key = Math.round(pred(r.x));
    const b = buckets.get(key) ?? { n: 0, sum: 0 };
    b.n++; b.sum += r.y;
    buckets.set(key, b);
  }
  for (const [key, b] of [...buckets.entries()].sort((x, y) => x[0] - y[0])) {
    console.log(`  estimate≈${String(key).padStart(2)}  n=${String(b.n).padStart(5)}  books ${(b.sum / b.n).toFixed(2)}`);
  }
}
