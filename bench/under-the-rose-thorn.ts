// Under the Rose, a third paper test: does the call earn its keep, and would a
// penalty suit do the job better? (Jeff, 2026-12-24. The game at the table is
// not changed by this file; see lab/under-the-rose.md.)
//
//   npx tsx bench/under-the-rose-thorn.ts [--deals=600] [--seed=1] [--seats=4] [--cards=7]
//       [--penalty=5] [--only=built,nocall,thorn,both,onecall] [--skill]
//
// Four games on the same deals:
//   built    the game as it ships: sealed bids and the call (the stake passes
//            between the two players), a table that strays 40 % of the time;
//   nocall   the same with no call: an exact-bid game with open hands;
//   thorn    no call, and a penalty suit ("the thorn"): one of the three suits
//            that is not trump, drawn at random; whoever takes the most cards
//            of it in tricks loses `--penalty` points (every seat tied for
//            most loses them);
//   both     the call and the thorn together;
//   onecall  the game as it ships, but one call a hand for the whole table:
//            the first leader sure enough takes it, and nobody calls after.
//
// Every seat is the paper tests' search player (bots/rosePlay.ts): it tries
// each legal card and plays the hand out with the rule player in every chair.
// Under a thorn the worth of a play-out to a seat also counts the penalty, so
// a seat sees the thorn cards a trick would bring it now and, less well, the
// ones later tricks would (the rule player in the play-outs knows nothing of
// the thorn: this is a lower bound on how well it can be played). The reader
// that follows each sealed bid is told the same worth.
//
// What is asked of each game:
//   - how often a bid is made, and how wide the hand's scores spread;
//   - dead chairs: cards played, from a choice of two or more, by a seat that
//     can no longer make its bid; and of those, how many still had something
//     to play for;
//   - how often the extra rule changed who won the hand;
//   - the deal's share: each deal is played twice with different random
//     numbers, and the two are asked whether the same seat won.
// `--skill` asks what knowing the thorn is worth: one seat in turn counts the
// penalty, the others play as if there were none.
// Intervals are 95 %: Wilson for a share, 1.96 standard errors for a mean.
import type { PRNG } from '../src/core/types.js';
import { mulberry32 } from '../src/modules/prng.js';
import { dealRose, roseScore } from '../src/modules/underTheRose.js';
import { cloneRose, drawBid, roseBids, roseLegal, rosePlayCard, rosePos, ruleCard, type RoseBelief, type RosePos } from '../src/bots/rosePlay.js';
import { ROSE_DEFAULTS, rosePrior, strayBid, topGuess } from '../src/bots/roseReader.js';

const arg = (name: string): string | undefined => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const num = (name: string, fallback: number): number => (arg(name) !== undefined ? Number(arg(name)) : fallback);
const deals = num('deals', 600);
const seed = num('seed', 1);
const seats = num('seats', 4);
const cards = num('cards', 7);
const penalty = num('penalty', 5);
const only = (arg('only') ?? 'built,nocall,thorn,both').split(',');
const O = ROSE_DEFAULTS;

interface Game {
  readonly call: boolean;
  readonly thorn: boolean;
  readonly stray: number;
  /** One call a hand for the whole table, not one a seat. */
  readonly oneCall?: boolean;
}
const GAMES: Readonly<Record<string, Game>> = {
  built: { call: true, thorn: false, stray: 0.4 },
  nocall: { call: false, thorn: false, stray: 0 },
  thorn: { call: false, thorn: true, stray: 0 },
  both: { call: true, thorn: true, stray: 0.4 },
  onecall: { call: true, thorn: false, stray: 0.4, oneCall: true },
};

/** A position and the thorn cards each seat has taken. `suit` -1: no thorn. */
interface Table {
  p: RosePos;
  took: number[];
  readonly suit: number;
}
const cloneTable = (t: Table): Table => ({ p: cloneRose(t.p), took: t.took.slice(), suit: t.suit });

/** Play a card; when it ends the trick, its thorn cards go to the winner. */
function play(t: Table, c: number): void {
  const last = t.p.trick.length === t.p.seats - 1;
  let n = 0;
  if (last && t.suit >= 0) for (const x of [...t.p.trick, c]) if (((x / 13) | 0) === t.suit) n++;
  rosePlayCard(t.p, c);
  if (last && n > 0) t.took[t.p.leader]! += n;
}

/** Does `seat` pay the thorn's penalty at these counts? */
const pays = (took: readonly number[], seat: number): boolean => {
  const most = Math.max(...took);
  return most > 0 && took[seat] === most;
};

/** What a finished play-out is worth to a seat: rosePlay's worth, less the penalty as a share of the bid's score. */
function worth(t: Table, seat: number, bid: number, counts: boolean): number {
  const won = t.p.won[seat]!;
  const base = won === bid ? 1 : -0.02 * Math.abs(won - bid);
  return counts && t.suit >= 0 && pays(t.took, seat) ? base - penalty / (10 + bid) : base;
}

/** rosePlay's `cardValues`, on a table with a thorn. `counts`: does the seat count the penalty? */
function values(t: Table, bid: number, belief: RoseBelief, samples: number, rng: PRNG, legal: readonly number[], counts: boolean): number[] {
  const seat = t.p.turn;
  const out = new Array<number>(legal.length).fill(0);
  const bids = new Array<number>(t.p.seats).fill(0);
  for (let k = 0; k < samples; k++) {
    for (let s = 0; s < t.p.seats; s++) bids[s] = s === seat ? bid : drawBid(belief[s]!, rng);
    for (let i = 0; i < legal.length; i++) {
      const q = cloneTable(t);
      play(q, legal[i]!);
      while (q.p.left > 0) {
        const l = roseLegal(q.p, q.p.turn);
        play(q, l.length > 1 && rng.next() < O.eps ? l[rng.nextInt(l.length)]! : ruleCard(q.p, bids[q.p.turn]!, l));
      }
      out[i]! += worth(q, seat, bid, counts);
    }
  }
  return out.map((v) => v / samples);
}

/** roseReader's `observe`, with the same worth the seats play by. */
function observe(belief: RoseBelief, t: Table, card: number, legal: readonly number[], rng: PRNG): RoseBelief {
  const at = legal.indexOf(card);
  const flat = 1 / legal.length;
  const next = belief[t.p.turn]!.map((w, bid) => {
    if (w < 0.005) return w * flat;
    const v = values(t, bid, belief, O.readSamples, rng, legal, true);
    const peak = Math.max(...v);
    const e = v.map((x) => Math.exp(O.beta * (x - peak)));
    return w * (0.9 * (e[at]! / e.reduce((a, b) => a + b, 0)) + 0.1 * flat);
  });
  const total = next.reduce((a, b) => a + b, 0);
  return belief.map((w, s) => (s === t.p.turn ? next.map((x) => x / total) : w));
}

interface Hand {
  readonly bidPoints: number[];
  readonly callPoints: number[];
  readonly thornPoints: number[];
  readonly calls: number;
  readonly right: number;
  /** The tricks at which calls were made, summed. */
  readonly callTricks: number;
  /** Cards chosen from two or more; of them, by a seat whose bid was already lost; of those, with the thorn still open to it. */
  readonly choices: number;
  readonly dead: number;
  readonly deadButLive: number;
}

function playHand(start: RosePos, thornSuit: number, bids: readonly number[], prior: RoseBelief, game: Game, counts: readonly boolean[], rng: PRNG, readRng: PRNG): Hand {
  const t: Table = { p: cloneRose(start), took: new Array<number>(start.seats).fill(0), suit: game.thorn ? thornSuit : -1 };
  const n = start.seats;
  let belief = prior;
  const callPoints = new Array<number>(n).fill(0);
  const called = new Array<boolean>(n).fill(false);
  const exposed = new Array<boolean>(n).fill(false);
  let calls = 0;
  let right = 0;
  let callTricks = 0;
  let choices = 0;
  let dead = 0;
  let deadButLive = 0;
  while (t.p.left > 0) {
    const seat = t.p.turn;
    const trick = cards - t.p.left + 1;
    if (game.call && t.p.trick.length === 0 && trick >= 2 && !called[seat] && !(game.oneCall && calls > 0)) {
      // As the game ships: the leader calls the unbroken seal it is surest of, past even money by the margin.
      let target = -1;
      let surest = 0.5 + 0.05;
      for (let s = 0; s < n; s++) {
        const w = topGuess(belief[s]!).weight;
        if (s !== seat && !exposed[s] && w >= surest) {
          surest = w;
          target = s;
        }
      }
      if (target >= 0) {
        const guess = topGuess(belief[target]!);
        const stake = t.p.left;
        const ok = guess.bid === bids[target];
        called[seat] = true;
        calls++;
        callTricks += trick;
        if (ok) right++;
        callPoints[seat]! += ok ? stake : -stake;
        callPoints[target]! += ok ? -stake : stake;
        if (ok) exposed[target] = true;
        const was = belief[target]!;
        const left = 1 - was[guess.bid]!;
        const now = was.map((w, b) => (ok ? (b === guess.bid ? 1 : 0) : b === guess.bid ? 0 : w / left));
        belief = belief.map((w, s) => (s === target ? now : w));
      }
    }
    const legal = roseLegal(t.p, seat);
    let card = legal[0]!;
    if (legal.length > 1) {
      choices++;
      const bid = bids[seat]!;
      const lost = t.p.won[seat]! > bid || bid - t.p.won[seat]! > t.p.left;
      if (lost) {
        dead++;
        if (t.suit >= 0 && counts[seat]) deadButLive++;
      }
      const v = values(t, bid, belief, O.playSamples, rng, legal, counts[seat]!);
      let at = 0;
      v.forEach((x, i) => {
        if (x > v[at]!) at = i;
      });
      card = legal[at]!;
      if (game.call) belief = observe(belief, t, card, legal, readRng);
    }
    play(t, card);
  }
  return {
    bidPoints: t.p.won.map((w, s) => roseScore(bids[s]!, w)),
    callPoints,
    thornPoints: t.took.map((_, s) => (t.suit >= 0 && pays(t.took, s) ? -penalty : 0)),
    calls,
    right,
    callTricks,
    choices,
    dead,
    deadButLive,
  };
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
  get half(): number {
    return this.n < 2 ? 0 : 1.96 * Math.sqrt((this.sq / this.n - this.mean ** 2) / (this.n - 1));
  }
  toString(): string {
    return `${this.mean.toFixed(2)} ± ${this.half.toFixed(2)}`;
  }
}
const wilson = (hit: number, n: number): string => {
  if (n === 0) return 'n/a';
  const z = 1.96;
  const p = hit / n;
  const d = 1 + (z * z) / n;
  const mid = (p + (z * z) / (2 * n)) / d;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return `${(100 * p).toFixed(0)} % [${(100 * (mid - half)).toFixed(0)}, ${(100 * (mid + half)).toFixed(0)}]`;
};

/** The seats with the top score, as a key. */
const winners = (totals: readonly number[]): string => {
  const top = Math.max(...totals);
  return totals.map((x, s) => (x === top ? s : -1)).filter((s) => s >= 0).join(',');
};

function setUp(i: number, game: Game): { pos: RosePos; thornSuit: number; sealed: number[]; prior: RoseBelief } {
  const d = dealRose(seats, cards, mulberry32(seed * 1_000_003 + i));
  const pos = rosePos(d.hands, d.turned.suit, 0);
  const bids = roseBids(pos, 24, mulberry32(seed * 7919 + i), O.eps);
  const pick = mulberry32(seed * 611_953 + i);
  // The thorn: one of the three suits that is not trump.
  const thornSuit = (pos.trump + 1 + pick.nextInt(3)) % 4;
  const sealed = bids.natural.map((nat, s) => (pick.next() < game.stray ? strayBid(bids, s, pick.next()) : nat));
  return { pos, thornSuit, sealed, prior: rosePrior(bids, Math.max(0.02, game.stray)) };
}

const total = (h: Hand): number[] => h.bidPoints.map((b, s) => b + h.callPoints[s]! + h.thornPoints[s]!);

if (!process.argv.includes('--skill')) {
  console.log(`\n${deals} deals a game, each played twice; ${seats} seats, ${cards} cards, thorn penalty ${penalty}, seed ${seed}\n`);
  console.log('game   | bids made      | hand score    | spread in a hand | calls a hand | at trick | right          | dead choices   | of which live | rule changed the winner | same winner twice');
  for (const name of only) {
    const game = GAMES[name];
    if (!game) throw new Error(`no game '${name}'`);
    const all = new Array<boolean>(seats).fill(true);
    const score = new Mean();
    const spread = new Mean();
    let made = 0;
    let calls = 0;
    let right = 0;
    let callTricks = 0;
    let choices = 0;
    let dead = 0;
    let deadButLive = 0;
    let changed = 0;
    let same = 0;
    for (let i = 0; i < deals; i++) {
      const { pos, thornSuit, sealed, prior } = setUp(i, game);
      const keys: string[] = [];
      for (let rep = 0; rep < 2; rep++) {
        const h = playHand(pos, thornSuit, sealed, prior, game, all, mulberry32(seed * 104_729 + i * 31 + rep * 7), mulberry32(seed * 15_485_863 + i * 37 + rep * 11));
        const t = total(h);
        keys.push(winners(t));
        if (rep > 0) continue;
        t.forEach((x) => score.add(x));
        spread.add(Math.max(...t) - Math.min(...t));
        made += h.bidPoints.filter((b) => b > 0).length;
        calls += h.calls;
        callTricks += h.callTricks;
        right += h.right;
        choices += h.choices;
        dead += h.dead;
        deadButLive += h.deadButLive;
        if (winners(h.bidPoints) !== winners(t)) changed++;
      }
      if (keys[0] === keys[1]) same++;
    }
    console.log(
      [
        name.padEnd(6),
        wilson(made, deals * seats).padEnd(14),
        score.toString().padEnd(13),
        spread.toString().padEnd(16),
        (calls / deals).toFixed(2).padEnd(12),
        (calls > 0 ? (callTricks / calls).toFixed(1) : 'n/a').padEnd(8),
        wilson(right, calls).padEnd(14),
        wilson(dead, choices).padEnd(14),
        wilson(deadButLive, dead).padEnd(13),
        wilson(changed, deals).padEnd(23),
        wilson(same, deals),
      ].join(' | '),
    );
  }
} else {
  // What knowing the thorn is worth: one seat counts the penalty, the rest play as if there were none.
  const game = GAMES.thorn!;
  const aware = { pay: 0, made: 0, n: 0, pts: new Mean() };
  const blind = { pay: 0, made: 0, n: 0, pts: new Mean() };
  let mostDealt = 0;
  let payers = 0;
  for (let i = 0; i < deals; i++) {
    const { pos, thornSuit, sealed, prior } = setUp(i, game);
    const who = i % seats;
    const h = playHand(pos, thornSuit, sealed, prior, game, sealed.map((_, s) => s === who), mulberry32(seed * 104_729 + i * 31), mulberry32(seed * 15_485_863 + i * 37));
    const t = total(h);
    // Was the seat that paid the one dealt the most thorn cards?
    const held = Array.from({ length: seats }, (_, s) => {
      let m = pos.hands[s * 4 + thornSuit]!;
      let k = 0;
      for (; m !== 0; m &= m - 1) k++;
      return k;
    });
    const top = Math.max(...held);
    for (let s = 0; s < seats; s++) {
      const g = s === who ? aware : blind;
      g.n++;
      g.pts.add(t[s]!);
      if (h.thornPoints[s]! < 0) {
        g.pay++;
        payers++;
        if (held[s] === top) mostDealt++;
      }
      if (h.bidPoints[s]! > 0) g.made++;
    }
  }
  console.log(`\nThe thorn game, ${deals} deals, penalty ${penalty}: one seat in turn counts the penalty, the others do not.\n`);
  console.log(`seat that counts it: pays ${wilson(aware.pay, aware.n)}, makes its bid ${wilson(aware.made, aware.n)}, scores ${aware.pts.toString()}`);
  console.log(`seats that do not:   pay  ${wilson(blind.pay, blind.n)}, make their bid ${wilson(blind.made, blind.n)}, score ${blind.pts.toString()}`);
  console.log(`a seat that paid was dealt the most thorn cards (or tied for it): ${wilson(mostDealt, payers)}`);
}
