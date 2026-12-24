// Under the Rose, a third paper test: does the call earn its keep, and would a
// penalty suit do the job better? (Jeff, 2026-12-24. The game at the table is
// not changed by this file; see lab/under-the-rose.md.)
//
//   npx tsx bench/under-the-rose-thorn.ts [--deals=600] [--seed=1] [--seats=4] [--cards=7]
//       [--penalty=5] [--only=built,nocall,thorn,both,onecall,hidden,hiddenhonest,hiddenthorn] [--worlds=4] [--skill]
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
//            the first leader sure enough takes it, and nobody calls after;
//   hidden   the game as it ships, but each seat holds one card face down
//            (drawn at random from its seven) until it plays it;
//   hiddenhonest  the same with every seat sealing its natural bid;
//   hiddenthorn   the face-down card, the call and the thorn.
//
// Under a face-down card the table no longer knows the deal. The reader keeps
// `--worlds` guesses at it: in each, every seat's face-down card is a card
// drawn from those nobody can see. It works out the natural bids and follows
// each sealed bid in every guess, as it does on the open deal, and what the
// table believes is the average. A guess is put right when a face-down card
// is played, and says nothing about a play it could not have allowed. The
// seats themselves bid and play on the true deal: they are a little better
// informed than a real player, who would not know the other face-down cards.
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
import { cloneRose, drawBid, roseBids, roseCard, roseLegal, rosePlayCard, rosePos, ruleCard, type RoseBelief, type RoseBids, type RosePos } from '../src/bots/rosePlay.js';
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
  /** Cards each seat holds face down until it plays them. */
  readonly hide?: number;
  /** The seat picks them (its strongest, and the table knows that habit); otherwise the deal does. */
  readonly choose?: boolean;
  /** A wrong call turns up one of the caller's own face-down cards. */
  readonly reveal?: boolean;
  /** Each seat says aloud whether its bid is low (0 or 1) or high (2 or more). */
  readonly announce?: boolean;
  /** A right call turns up the face-down cards of the seat it caught. */
  readonly unmask?: boolean;
}
const GAMES: Readonly<Record<string, Game>> = {
  built: { call: true, thorn: false, stray: 0.4 },
  nocall: { call: false, thorn: false, stray: 0 },
  thorn: { call: false, thorn: true, stray: 0 },
  both: { call: true, thorn: true, stray: 0.4 },
  onecall: { call: true, thorn: false, stray: 0.4, oneCall: true },
  hidden: { call: true, thorn: false, stray: 0.4, hide: 1 },
  hiddenhonest: { call: true, thorn: false, stray: 0, hide: 1 },
  hiddenthorn: { call: true, thorn: true, stray: 0.4, hide: 1 },
};
/** A mix by name: `h2` two cards face down, then any of `c` chosen, `r` a wrong call turns one up, `a` low or high announced, `n` natural bids only, `x` no call. */
function gameOf(name: string): Game | undefined {
  const m = /^h(\d)([crantx]*)$/.exec(name);
  if (!m) return GAMES[name];
  const f = m[2]!;
  return { call: !f.includes('x'), thorn: false, stray: f.includes('n') ? 0 : 0.4, hide: Number(m[1]), choose: f.includes('c'), reveal: f.includes('r'), announce: f.includes('a'), unmask: f.includes('t') };
}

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
  /** Seats whose bid was called right. */
  readonly caught: readonly boolean[];
  /** Cards chosen from two or more; of them, by a seat whose bid was already lost; of those, with the thorn still open to it. */
  readonly choices: number;
  readonly dead: number;
  readonly deadButLive: number;
}

/** One guess at a deal with face-down cards: the position as guessed, the card standing in for each seat's face-down one (-1 once that is played), and the belief kept in it. */
interface World {
  t: Table;
  stand: number[][];
  belief: RoseBelief;
}
const has = (p: RosePos, seat: number, c: number): boolean => (p.hands[seat * 4 + ((c / 13) | 0)]! & (1 << (c % 13))) !== 0;
const setCard = (p: RosePos, seat: number, c: number, on: boolean): void => {
  const k = seat * 4 + ((c / 13) | 0);
  p.hands[k] = on ? p.hands[k]! | (1 << (c % 13)) : p.hands[k]! & ~(1 << (c % 13));
};
/** A guess at the deal as one seat sees it: its own face-down cards are the true ones. */
function ownView(g: RosePos, seat: number, mine: readonly number[], stand: readonly (readonly number[])[], n: number): void {
  mine.forEach((c, j) => {
    const x = stand[seat]![j]!;
    if (x < 0 || has(g, seat, c)) return;
    for (let o = 0; o < n; o++) {
      if (o !== seat && has(g, o, c)) {
        setCard(g, o, c, false);
        setCard(g, o, x, true);
      }
    }
    setCard(g, seat, x, false);
    setCard(g, seat, c, true);
  });
}
const mostOften = (xs: readonly number[]): number => {
  let best = xs[0] ?? 0;
  let count = 0;
  for (const x of xs) {
    const k = xs.filter((y) => y === x).length;
    if (k > count) {
      best = x;
      count = k;
    }
  }
  return best;
};
const average = (beliefs: readonly RoseBelief[]): RoseBelief => beliefs[0]!.map((w, s) => w.map((_, b) => beliefs.reduce((sum, x) => sum + x[s]![b]!, 0) / beliefs.length));

function playHand(
  start: RosePos,
  thornSuit: number,
  bids: readonly number[],
  prior: RoseBelief,
  game: Game,
  counts: readonly boolean[],
  rng: PRNG,
  readRng: PRNG,
  guesses: readonly { readonly pos: RosePos; readonly stand: readonly (readonly number[])[]; readonly prior: RoseBelief }[] = [],
  down: readonly (readonly number[])[] = [],
  /** A seat that calls from the cards alone: the belief before any card was played, less the numbers struck. */
  counter = -1,
): Hand {
  const t: Table = { p: cloneRose(start), took: new Array<number>(start.seats).fill(0), suit: game.thorn ? thornSuit : -1 };
  const n = start.seats;
  // With face-down cards the table's belief is the average over its guesses at the deal.
  const worlds: World[] = guesses.map((g) => ({ t: { p: cloneRose(g.pos), took: new Array<number>(start.seats).fill(0), suit: t.suit }, stand: g.stand.map((x) => x.slice()), belief: g.prior }));
  // A face-down card shown (played, or turned up by a wrong call): every guess is put right, and a seat guessed to hold it takes the stand-in.
  const show = (w: World, seat: number, card: number): void => {
    const j = down[seat]?.indexOf(card) ?? -1;
    if (j < 0) return;
    const x = w.stand[seat]![j]!;
    if (x < 0) return;
    if (!has(w.t.p, seat, card)) {
      for (let o = 0; o < n; o++) {
        if (o !== seat && has(w.t.p, o, card)) {
          setCard(w.t.p, o, card, false);
          setCard(w.t.p, o, x, true);
          w.stand[o]![w.stand[o]!.indexOf(card)] = x;
        }
      }
      setCard(w.t.p, seat, x, false);
      setCard(w.t.p, seat, card, true);
    }
    w.stand[seat]![j] = -1;
  };
  let belief = worlds.length > 0 ? average(worlds.map((w) => w.belief)) : prior;
  let unread = belief;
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
        const w = topGuess((seat === counter ? unread : belief)[s]!).weight;
        if (s !== seat && !exposed[s] && w >= surest) {
          surest = w;
          target = s;
        }
      }
      if (target >= 0) {
        const guess = topGuess((seat === counter ? unread : belief)[target]!);
        const stake = t.p.left;
        const ok = guess.bid === bids[target];
        called[seat] = true;
        calls++;
        callTricks += trick;
        if (ok) right++;
        callPoints[seat]! += ok ? stake : -stake;
        callPoints[target]! += ok ? -stake : stake;
        if (ok) exposed[target] = true;
        const fold = (bel: RoseBelief): RoseBelief => {
          const was = bel[target]!;
          const left = 1 - was[guess.bid]!;
          const now = was.map((w, b) => (ok ? (b === guess.bid ? 1 : 0) : b === guess.bid ? 0 : left > 0 ? w / left : 1 / (was.length - 1)));
          return bel.map((w, s) => (s === target ? now : w));
        };
        belief = fold(belief);
        unread = fold(unread);
        for (const w of worlds) w.belief = fold(w.belief);
        if (!ok && game.reveal) {
          const c = down[seat]?.find((x) => has(t.p, seat, x));
          if (c !== undefined) for (const w of worlds) show(w, seat, c);
        }
        if (ok && game.unmask) for (const c of down[target] ?? []) if (has(t.p, target, c)) for (const w of worlds) show(w, target, c);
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
      // With cards face down a seat plays what it can see: each guess at the deal, with its own cards put right.
      let v: number[];
      if (worlds.length === 0) v = values(t, bid, belief, O.playSamples, rng, legal, counts[seat]!);
      else {
        v = legal.map(() => 0);
        const each = Math.max(1, Math.ceil(O.playSamples / worlds.length));
        for (const w of worlds) {
          const q = cloneTable(w.t);
          ownView(q.p, seat, down[seat]!, w.stand, n);
          values(q, bid, belief, each, rng, legal, counts[seat]!).forEach((x, i) => (v[i]! += x / worlds.length));
        }
      }
      let at = 0;
      v.forEach((x, i) => {
        if (x > v[at]!) at = i;
      });
      card = legal[at]!;
      if (game.call && worlds.length === 0) belief = observe(belief, t, card, legal, readRng);
    }
    if (worlds.length > 0) {
      for (const w of worlds) {
        show(w, seat, card);
        const wl = roseLegal(w.t.p, seat);
        // A play the guess could not have allowed tells it nothing.
        if (game.call && wl.length > 1 && wl.includes(card)) w.belief = observe(w.belief, w.t, card, wl, readRng);
        play(w.t, card);
      }
      belief = average(worlds.map((w) => w.belief));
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
    caught: exposed,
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

const nWorlds = num('worlds', 4);

function setUp(i: number, game: Game): { pos: RosePos; thornSuit: number; sealed: number[]; natural: number[]; prior: RoseBelief; guesses: { pos: RosePos; stand: number[][]; prior: RoseBelief }[]; down: number[][] } {
  const d = dealRose(seats, cards, mulberry32(seed * 1_000_003 + i));
  const pos = rosePos(d.hands, d.turned.suit, 0);
  const bids = roseBids(pos, 24, mulberry32(seed * 7919 + i), O.eps);
  const pick = mulberry32(seed * 611_953 + i);
  // The thorn: one of the three suits that is not trump.
  const thornSuit = (pos.trump + 1 + pick.nextInt(3)) % 4;
  const k = game.hide ?? 0;
  const stray = Math.max(0.02, game.stray);
  if (k === 0) {
    const sealed = bids.natural.map((nat, s) => (pick.next() < game.stray ? strayBid(bids, s, pick.next()) : nat));
    return { pos, thornSuit, sealed, natural: bids.natural.slice(), prior: announced(rosePrior(bids, stray), sealed, game), guesses: [], down: [] };
  }
  // Each seat's face-down cards, and the cards nobody can see: those and the undealt ones, the turned card apart.
  const strength = (c: number): number => (((c / 13) | 0) === pos.trump ? 13 : 0) + (c % 13);
  const down = d.hands.map((h) => {
    const cs = h.map(roseCard);
    if (game.choose) return cs.sort((a, b) => strength(b) - strength(a)).slice(0, k);
    const out: number[] = [];
    for (let j = 0; j < k; j++) out.push(cs.splice(pick.nextInt(cs.length), 1)[0]!);
    return out;
  });
  // A chosen card is the seat's strongest, so it is no weaker than the best card the seat shows.
  const floor = d.hands.map((h, s) => (game.choose ? Math.max(-1, ...h.map(roseCard).filter((c) => !down[s]!.includes(c)).map(strength)) : -1));
  const seen = new Set(d.hands.flat().map(roseCard));
  seen.add(roseCard(d.turned));
  const pool = down.flat();
  for (let c = 0; c < 52; c++) if (!seen.has(c)) pool.push(c);
  const guesses: { pos: RosePos; stand: number[][]; prior: RoseBelief }[] = [];
  const own: number[][] = Array.from({ length: seats }, () => []);
  let odd: RoseBids[] = [];
  for (let w = 0; w < nWorlds; w++) {
    const g = cloneRose(pos);
    const left = pool.slice();
    down.forEach((cs, s) => cs.forEach((c) => setCard(g, s, c, false)));
    const stand = down.map((cs, s) =>
      cs.map(() => {
        const fits = left.filter((c) => strength(c) >= floor[s]!);
        const from = fits.length > 0 ? fits : left;
        const x = from[pick.nextInt(from.length)]!;
        left.splice(left.indexOf(x), 1);
        return x;
      }),
    );
    stand.forEach((xs, s) => xs.forEach((x) => setCard(g, s, x, true)));
    const gb = roseBids(g, 16, mulberry32(seed * 31_337 + i * 13 + w), O.eps);
    guesses.push({ pos: g, stand, prior: rosePrior(gb, stray) });
    // What each seat would bid in this guess, with its own cards put right.
    const mine: RoseBids[] = [];
    for (let s = 0; s < seats; s++) {
      const v = cloneRose(g);
      ownView(v, s, down[s]!, stand, seats);
      const vb = roseBids(v, 12, mulberry32(seed * 52_361 + i * 17 + w * 5 + s), O.eps);
      own[s]!.push(vb.natural[s]!);
      mine.push(vb);
    }
    if (w === 0) odd = mine;
  }
  const sealed = own.map((xs, s) => (pick.next() < game.stray ? strayBid(odd[s]!, s, pick.next()) : mostOften(xs)));
  return { pos, thornSuit, sealed, natural: own.map(mostOften), prior: rosePrior(bids, stray), guesses: guesses.map((g) => ({ ...g, prior: announced(g.prior, sealed, game) })), down };
}

/** Low or high said aloud: a belief keeps only the numbers on the side each seat named. */
function announced(prior: RoseBelief, sealed: readonly number[], game: Game): RoseBelief {
  if (!game.announce) return prior;
  return prior.map((w, s) => {
    const high = sealed[s]! >= 2;
    const kept = w.map((x, b) => (b >= 2 === high ? Math.max(x, 1e-6) : 0));
    const sum = kept.reduce((a, x) => a + x, 0);
    return kept.map((x) => x / sum);
  });
}

const total = (h: Hand): number[] => h.bidPoints.map((b, s) => b + h.callPoints[s]! + h.thornPoints[s]!);

if (!process.argv.includes('--skill')) {
  console.log(`\n${deals} deals a game, each played twice; ${seats} seats, ${cards} cards, thorn penalty ${penalty}, seed ${seed}\n`);
  console.log('game   | bids made      | hand score    | spread in a hand | calls a hand | at trick | right          | dead choices   | of which live | rule changed the winner | same winner twice');
  for (const name of only) {
    const game = gameOf(name);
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
    // By the kind of bid sealed: [plain, odd] seats, bids made, caught by a call, and the hand's points.
    const kind = [0, 1].map(() => ({ n: 0, made: 0, caught: 0, pts: new Mean() }));
    const counts = process.argv.includes('--counter');
    const callPts = [new Mean(), new Mean()];
    for (let i = 0; i < deals; i++) {
      const { pos, thornSuit, sealed, natural, prior, guesses, down } = setUp(i, game);
      const keys: string[] = [];
      for (let rep = 0; rep < 2; rep++) {
        const h = playHand(pos, thornSuit, sealed, prior, game, all, mulberry32(seed * 104_729 + i * 31 + rep * 7), mulberry32(seed * 15_485_863 + i * 37 + rep * 11), guesses, down, counts ? i % seats : -1);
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
        sealed.forEach((b, s) => {
          const g = kind[b === natural[s] ? 0 : 1]!;
          g.n++;
          if (h.bidPoints[s]! > 0) g.made++;
          if (h.caught[s]) g.caught++;
          g.pts.add(t[s]!);
          callPts[counts && s === i % seats ? 1 : 0]!.add(h.callPoints[s]!);
        });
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
    const [plain, odd] = kind as [(typeof kind)[0], (typeof kind)[0]];
    console.log(`         plain bid: made ${wilson(plain.made, plain.n)}, caught ${wilson(plain.caught, plain.n)}, hand ${plain.pts.toString()}   |   odd bid: made ${wilson(odd.made, odd.n)}, caught ${wilson(odd.caught, odd.n)}, hand ${odd.pts.toString()}`);
    if (counts) console.log(`         from calls, a hand: a seat that reads the play ${callPts[0]!.toString()}, the seat that only counts cards ${callPts[1]!.toString()}`);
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
