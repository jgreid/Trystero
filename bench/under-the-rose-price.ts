// Under the Rose, the second paper test: what should a call cost?
// (The game is a proposal; see modules/underTheRose.ts and lab/under-the-rose.md.)
//
//   npx tsx bench/under-the-rose-price.ts [--deals=2000] [--seed=1] [--seats=4] [--cards=7]
//       [--rule=bank1|bank2|bank3|seat1|seat2|seat3] [--stakes=linear|steep|flat|open] [--margin=0.05]
//       [--stray=0.1,0.3,0.5,0.7] [--disguise=0] [--calibration]
//
// The first test found bids readable and the proposed call close to free
// money. Here calls are really made (a right call breaks the seal, a wrong one
// strikes the number, the points move) under a rule named on the command line:
//   bank / seat   who pays a right call: the bank, or the seat that was read;
//   1 / 2 / 3     how many stakes a wrong call costs, paid to the seat called.
// A seat on lead calls the unbroken seal it is surest of once that clears
// break-even by `--margin`.
//
// How often a table strays from its natural bid is what the rule is meant to
// settle, so each row sets a habit (every seat strays that share of the time,
// and the reader is told so) and asks whether the habit holds: do the seats
// that strayed that hand come out ahead of the seats that did not? Straying is
// dealt at random, so the two groups hold the same cards on average and the
// difference is what straying is worth at that habit. A habit holds where the
// difference is nought: below it straying pays and the table strays more,
// above it the table strays less.
//
// `--disguise=m` has half the seats, picked at random each hand, hide in the
// play at margin m, and reports what hiding is worth the same way.
// Intervals are 95 %: Wilson for a share, 1.96 standard errors for a mean or a difference.
import { mulberry32 } from '../src/modules/prng.js';
import { dealRose } from '../src/modules/underTheRose.js';
import { roseBids, rosePos } from '../src/bots/rosePlay.js';
import { ROSE_DEFAULTS, playRoseHand, rosePrior, strayBid, type RoseCallRule, type RoseOptions } from '../src/bots/roseReader.js';

const arg = (name: string): string | undefined => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const num = (name: string, fallback: number): number => (arg(name) !== undefined ? Number(arg(name)) : fallback);

const deals = num('deals', 2000);
const seed = num('seed', 1);
const seats = num('seats', 4);
const cards = num('cards', 7);
const margin = num('margin', 0.05);
const disguise = num('disguise', 0);
const habits = (arg('stray') ?? '0.1,0.3,0.5,0.7').split(',').map(Number);
const ruleName = arg('rule') ?? 'bank1';
const stakesName = arg('stakes') ?? 'linear';

/** The stake at the lead to each trick: the proposal's (tricks left, none at the first trick) and three other shapes. */
function stakesFor(name: string): number[] {
  const left = Array.from({ length: cards }, (_, k) => cards - k);
  switch (name) {
    case 'linear':
      return left.map((s, k) => (k === 0 ? 0 : s));
    case 'open':
      return left;
    case 'flat':
      return left.map((_, k) => (k === 0 ? 0 : 3));
    case 'steep':
      // About half as much again at each earlier trick: 1, 2, 3, 4, 6, 9 from the last trick back.
      return left.map((s, k) => (k === 0 ? 0 : ([1, 2, 3, 4, 6, 9, 13, 19][s - 1] ?? 19)));
    default:
      throw new Error(`no stakes '${name}'`);
  }
}

function ruleFor(name: string): RoseCallRule {
  const m = /^(bank|seat)([123])$/.exec(name);
  if (!m) throw new Error(`no rule '${name}'`);
  return { stakes: stakesFor(stakesName), wrongTimes: Number(m[2]), paidBy: m[1] as 'bank' | 'seat', margin };
}

class Mean {
  sum = 0;
  sq = 0;
  n = 0;
  add(x: number): void {
    this.n++;
    this.sum += x;
    this.sq += x * x;
  }
  get mean(): number {
    return this.n === 0 ? 0 : this.sum / this.n;
  }
  /** The variance of the mean. */
  get vm(): number {
    return this.n < 2 ? 0 : (this.sq / this.n - this.mean ** 2) / (this.n - 1);
  }
}
const signed = (x: number): string => `${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(2)}`;
const diff = (a: Mean, b: Mean): string => `${signed(a.mean - b.mean)} ± ${(1.96 * Math.sqrt(a.vm + b.vm)).toFixed(2)}`;
const wilson = (hit: number, n: number): string => {
  if (n === 0) return 'n/a';
  const z = 1.96;
  const p = hit / n;
  const d = 1 + (z * z) / n;
  const mid = (p + (z * z) / (2 * n)) / d;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return `${(100 * p).toFixed(0)} % [${(100 * (mid - half)).toFixed(0)}, ${(100 * (mid + half)).toFixed(0)}]`;
};

const rule = ruleFor(ruleName);
const opts: RoseOptions = { ...ROSE_DEFAULTS, live: rule, disguise };

console.log(`\n## Rule ${ruleName}, stakes ${stakesName} (${rule.stakes.join(' ')}), margin ${margin}${disguise > 0 ? `, half the seats disguise at ${disguise}` : ''}`);
console.log(`${deals} deals a row, ${seats} seats, ${cards} cards, seed ${seed}\n`);
console.log('strays | calls a seat a hand | right          | mean trick | caller pts | bids made | total, natural | total, stray | stray − natural | of which bid | called' + (disguise > 0 ? ' | hide − plain' : ''));

const buckets = Array.from({ length: 10 }, () => ({ hit: 0, n: 0 }));

for (const habit of habits) {
  const total = { natural: new Mean(), stray: new Mean() };
  const bidPart = { natural: new Mean(), stray: new Mean() };
  const calledPart = { natural: new Mean(), stray: new Mean() };
  const hide = { plain: new Mean(), hidden: new Mean() };
  const caller = new Mean();
  let made = 0;
  let nCalls = 0;
  let right = 0;
  let trickSum = 0;
  for (let i = 0; i < deals; i++) {
    const d = dealRose(seats, cards, mulberry32(seed * 1_000_003 + i));
    const pos = rosePos(d.hands, d.turned.suit, 0);
    const bids = roseBids(pos, 24, mulberry32(seed * 7919 + i), opts.eps);
    const pick = mulberry32(seed * 611_953 + i);
    const strayed = bids.natural.map(() => pick.next() < habit);
    const sealed = bids.natural.map((n, s) => (strayed[s] ? strayBid(bids, s, pick.next()) : n));
    const hiding = bids.natural.map(() => disguise > 0 && pick.next() < 0.5);
    const hand = playRoseHand(
      pos,
      sealed,
      rosePrior(bids, habit),
      { ...opts, disguiseBy: hiding },
      mulberry32(seed * 104_729 + i * 31),
      mulberry32(seed * 15_485_863 + i * 37),
    );
    for (let s = 0; s < seats; s++) {
      const group = strayed[s] ? 'stray' : 'natural';
      const all = hand.scores[s]! + hand.callPoints[s]! + hand.targetPoints[s]!;
      total[group].add(all);
      bidPart[group].add(hand.scores[s]!);
      calledPart[group].add(hand.targetPoints[s]!);
      caller.add(hand.callPoints[s]!);
      (hiding[s] ? hide.hidden : hide.plain).add(all);
      if (hand.scores[s]! > 0) made++;
    }
    for (const c of hand.calls) {
      nCalls++;
      trickSum += c.trick;
      if (c.right) right++;
      const b = buckets[Math.min(9, Math.floor(c.weight * 10))]!;
      b.n++;
      if (c.right) b.hit++;
    }
  }
  const n = deals * seats;
  console.log(
    [
      habit.toFixed(2).padEnd(6),
      (nCalls / n).toFixed(2).padEnd(19),
      wilson(right, nCalls).padEnd(14),
      (nCalls > 0 ? trickSum / nCalls : 0).toFixed(1).padEnd(10),
      signed(caller.mean).padEnd(10),
      `${((100 * made) / n).toFixed(0)} %`.padEnd(9),
      total.natural.mean.toFixed(2).padEnd(14),
      total.stray.mean.toFixed(2).padEnd(12),
      diff(total.stray, total.natural).padEnd(15),
      signed(bidPart.stray.mean - bidPart.natural.mean).padEnd(12),
      signed(calledPart.stray.mean - calledPart.natural.mean),
      ...(disguise > 0 ? [diff(hide.hidden, hide.plain)] : []),
    ].join(' | '),
  );
}

if (process.argv.includes('--calibration')) {
  console.log('\nThe weight on a call against how often it was right (all rows above):');
  buckets.forEach((b, k) => {
    if (b.n > 0) console.log(`  ${(k / 10).toFixed(1)}–${((k + 1) / 10).toFixed(1)}: ${wilson(b.hit, b.n)} of ${b.n}`);
  });
}
