// Under the Rose, the paper test: can a sealed bid be read from open play at
// about the right rate? (The game is a proposal; see modules/underTheRose.ts
// and lab/under-the-rose.md for the numbers and the verdict.)
//
//   npx tsx bench/under-the-rose.ts [--deals=2000] [--seats=4] [--cards=7] [--seed=1]
//       [--odd=0.3] [--odd-deals=600] [--first-call=2] [--call-at=0.6]
//       [--play-samples=16] [--read-samples=8] [--beta=8] [--disguise=0] [--reader-floor=0.1]
//       [--only=honest|mixed]
//
// Each deal is bid from the open cards (the natural bid) and played once by a
// table of the search player while the public reader watches. Two tables: an
// honest one, where every seat seals its natural bid, and a mixed one, where
// each seat seals the odd bid (one off) `--odd` of the time. Rows:
//   1. how often the reader's likeliest bid is the true one, at the lead to each trick;
//   2. what the leader's best call is worth at each trick under the stake, and if a wrong call cost twice the stake;
//   3. what the odd bid costs: how often one seat makes its natural bid, and one more, one fewer;
//   4. the mean hand score by seat from the first leader;
//   5. milliseconds a decision.
// Intervals are 95 %: Wilson for a share, 1.96 standard errors for a mean.
import { mulberry32 } from '../src/modules/prng.js';
import { dealRose, roseStake } from '../src/modules/underTheRose.js';
import { roseBids, rosePos, type RoseBids } from '../src/bots/rosePlay.js';
import { ROSE_DEFAULTS, playRoseHand, rosePrior, strayBid, type RoseHand, type RoseOptions } from '../src/bots/roseReader.js';

const arg = (name: string): string | undefined => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const num = (name: string, fallback: number): number => (arg(name) !== undefined ? Number(arg(name)) : fallback);

const deals = num('deals', 2000);
const seats = num('seats', 4);
const cards = num('cards', 7);
const seed = num('seed', 1);
const oddShare = num('odd', 0.3);
const oddDeals = Math.min(deals, num('odd-deals', 600));
const only = arg('only');
const opts: RoseOptions = {
  ...ROSE_DEFAULTS,
  firstCall: num('first-call', ROSE_DEFAULTS.firstCall),
  callAt: num('call-at', ROSE_DEFAULTS.callAt),
  playSamples: num('play-samples', ROSE_DEFAULTS.playSamples),
  readSamples: num('read-samples', ROSE_DEFAULTS.readSamples),
  beta: num('beta', ROSE_DEFAULTS.beta),
  disguise: num('disguise', ROSE_DEFAULTS.disguise),
};
const BID_SAMPLES = 24;
/** The least straying the reader allows for, so that an honest table's reader is not simply told the answer. */
const READER_FLOOR = num('reader-floor', 0.1);

// ─── Small statistics ──────────────────────────────────────────────────

class Share {
  hit = 0;
  n = 0;
  add(ok: boolean): void {
    this.n++;
    if (ok) this.hit++;
  }
  /** "62 % [59, 65]", a Wilson interval. */
  toString(): string {
    if (this.n === 0) return 'n/a';
    const z = 1.96;
    const p = this.hit / this.n;
    const d = 1 + (z * z) / this.n;
    const mid = (p + (z * z) / (2 * this.n)) / d;
    const half = (z * Math.sqrt((p * (1 - p)) / this.n + (z * z) / (4 * this.n * this.n))) / d;
    const pc = (x: number): string => (100 * x).toFixed(0);
    return `${pc(p)} % [${pc(mid - half)}, ${pc(mid + half)}]`;
  }
  get rate(): number {
    return this.n === 0 ? 0 : this.hit / this.n;
  }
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
  toString(): string {
    if (this.n < 2) return 'n/a';
    const m = this.mean;
    const se = Math.sqrt((this.sq / this.n - m * m) / (this.n - 1));
    return `${m.toFixed(2)} ± ${(1.96 * se).toFixed(2)}`;
  }
}

const by = <T>(n: number, make: () => T): T[] => Array.from({ length: n }, make);

// ─── One deal ─────────────────────────────────────────────────────────

interface Dealt {
  readonly pos: ReturnType<typeof rosePos>;
  readonly bids: RoseBids;
}

function dealt(i: number): Dealt {
  const d = dealRose(seats, cards, mulberry32(seed * 1_000_003 + i));
  const pos = rosePos(d.hands, d.turned.suit, 0);
  return { pos, bids: roseBids(pos, BID_SAMPLES, mulberry32(seed * 7919 + i), opts.eps) };
}

const play = (d: Dealt, sealed: readonly number[], stray: number, i: number, salt: number): RoseHand =>
  playRoseHand(d.pos, sealed, rosePrior(d.bids, Math.max(stray, READER_FLOOR)), opts, mulberry32(seed * 104_729 + i * 31 + salt), mulberry32(seed * 15_485_863 + i * 37 + salt));

// ─── A table ──────────────────────────────────────────────────────────

interface Tally {
  readonly reads: Share[];
  readonly truth: Mean[];
  readonly leads: Share[];
  readonly calls: Share;
  readonly callPoints: Mean;
  readonly score: Mean[];
  readonly made: Share;
  decisions: number;
  ms: number;
}

function runTable(odd: number): Tally {
  const t: Tally = {
    reads: by(cards, () => new Share()),
    truth: by(cards, () => new Mean()),
    leads: by(cards, () => new Share()),
    calls: new Share(),
    callPoints: new Mean(),
    score: by(seats, () => new Mean()),
    made: new Share(),
    decisions: 0,
    ms: 0,
  };
  for (let i = 0; i < deals; i++) {
    const d = dealt(i);
    const pick = mulberry32(seed * 611_953 + i);
    const sealed = d.bids.natural.map((n, s) => (pick.next() < odd ? strayBid(d.bids, s, pick.next()) : n));
    const began = performance.now();
    const hand = play(d, sealed, odd, i, 0);
    t.ms += performance.now() - began;
    t.decisions += hand.decisions;
    for (const r of hand.reads) {
      t.reads[r.trick - 1]!.add(r.right);
      t.truth[r.trick - 1]!.add(r.truth);
    }
    for (const l of hand.leads) t.leads[l.trick - 1]!.add(l.right);
    hand.scores.forEach((sc, s) => {
      t.score[s]!.add(sc);
      t.made.add(sc > 0);
      t.callPoints.add(hand.callPoints[s]!);
      if (hand.callPoints[s] !== 0) t.calls.add(hand.callPoints[s]! > 0);
    });
  }
  return t;
}

function report(name: string, t: Tally): void {
  console.log(`\n## ${name} table: ${deals} deals, ${seats} seats, ${cards} cards (seed ${seed}${opts.disguise > 0 ? `, disguise ${opts.disguise}` : ''})\n`);
  console.log('Reader, at the lead to each trick (every seat):');
  console.log('trick | likeliest bid is the true one | mean weight on the true bid');
  t.reads.forEach((s, k) => console.log(`${k + 1}     | ${s.toString().padEnd(29)} | ${t.truth[k]!.mean.toFixed(2)}`));
  console.log("\nThe leader's best call, at the lead to each trick:");
  console.log('trick | stake | right          | points a call | if a wrong call cost double');
  t.leads.forEach((s, k) => {
    const stake = roseStake(k + 1, cards, opts.firstCall);
    console.log(`${k + 1}     | ${String(stake).padEnd(5)} | ${s.toString().padEnd(14)} | ${(stake * (2 * s.rate - 1)).toFixed(2).padEnd(13)} | ${(stake * (3 * s.rate - 2)).toFixed(2)}`);
  });
  console.log(`\nA seat that calls the first time its top guess passes ${opts.callAt}:`);
  console.log(`  calls a seat a hand ${(t.calls.n / t.made.n).toFixed(2)}, right ${t.calls.toString()}, points a seat a hand ${t.callPoints.toString()}`);
  console.log(`\nBids made: ${t.made.toString()}`);
  console.log('Mean hand score by seat from the first leader (calls apart):');
  console.log('  ' + t.score.map((m, s) => `${s}: ${m.toString()}`).join('   '));
  console.log(`\nSearch cost: ${(t.ms / Math.max(1, t.decisions)).toFixed(1)} ms a decision (the seat's search and the reader's update), ${(t.ms / deals).toFixed(0)} ms a hand`);
}

// ─── The odd bid's price ───────────────────────────────────────────────

function oddPrice(): void {
  const natural = new Share();
  const up = new Share();
  const down = new Share();
  const oddBid = new Share();
  for (let i = 0; i < oddDeals; i++) {
    const d = dealt(i);
    const seat = i % seats;
    const n = d.bids.natural[seat]!;
    const made = (bid: number, salt: number): boolean => {
      const sealed = d.bids.natural.map((b, s) => (s === seat ? bid : b));
      return play(d, sealed, oddShare, i, salt).won[seat] === bid;
    };
    natural.add(made(n, 1));
    const ups = n < cards ? made(n + 1, 2) : null;
    const downs = n > 0 ? made(n - 1, 3) : null;
    if (ups !== null) up.add(ups);
    if (downs !== null) down.add(downs);
    const which = d.bids.odd[seat] === n + 1 ? ups : downs;
    if (which !== null) oddBid.add(which);
  }
  console.log(`\n## The odd bid's price: ${oddDeals} deals, one seat forced, the rest natural\n`);
  console.log(`natural bid made        ${natural.toString()}`);
  console.log(`one more made           ${up.toString()}`);
  console.log(`one fewer made          ${down.toString()}`);
  console.log(`the odd bid made        ${oddBid.toString()}   (the better of the two by the open cards)`);
  console.log(`odd / natural           ${(oddBid.rate / Math.max(1e-9, natural.rate)).toFixed(2)}`);
}

if (only !== 'mixed') report('Honest', runTable(0));
if (only !== 'honest') report(`Mixed (odd bid ${oddShare})`, runTable(oddShare));
if (only === undefined && oddDeals > 0) oddPrice();
