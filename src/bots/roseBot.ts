// Under the Rose at the table: the bots' bid, card and call.
//
// The paper tests' player and reader (rosePlay.ts, roseReader.ts) seated in a
// real chair. A bot is asked one decision at a time and remembers nothing, so
// each time it rebuilds the hand from what it is shown: the deal (the cards
// still held plus the cards played), the natural bids that follow from it,
// and the belief about every seat's sealed bid after each card played and
// each call made. Its random draws are seeded from what it sees, so a
// decision asked twice is answered alike. The reading is kept between
// decisions of one hand.
//
// Each seat turns one card of its choice face down before the bidding (the
// def's own `passing.suggest` picks a bot's) and holds it so until it plays
// it. A bot is handed the
// others' as card backs (`sealedFor`, or a state rebuilt from a view), so it
// cannot know the deal: it keeps a few guesses at it, reads the table in each,
// and believes the average (lab/under-the-rose.md, "A card under the rose").
//
// What a bot knows beyond that is its own bid and its own face-down card, and
// only those: another seat's bid is read from `state.bids` only once its seal
// is broken (`hiddenBids`). tests/underTheRoseTable.test.ts holds every level
// to it.
//
// Three levels, by the chair's bot:
//   0 (Novice)      bids its natural number, plays by rule, never calls.
//   1 (Tactician)   bids its natural number, searches each card, calls when
//                   it is well past even money.
//   2 (Forecaster,  seals an odd bid where that costs it little (under three
//      Strategist)  points on average: about one hand in three), searches deeper,
//                   hides its number among cards worth about the same, and
//                   calls nearer even money.
// The numbers are the paper tests' (lab/under-the-rose.md) and the Arena's.

import type { Card, HandState, SeatIndex } from '../core/types.js';
import { challengeOpen, isCardBack } from '../core/types.js';
import { ROSE_MADE } from '../modules/underTheRose.js';
import { mulberry32 } from '../modules/prng.js';
import { ROSE_SUITS, cardValues, cloneRose, roseBids, roseCard, roseLegal, rosePlayCard, rosePos, ruleCard, type RoseBelief, type RoseBids, type RosePos } from './rosePlay.js';
import { ROSE_DEFAULTS, observe, rosePrior, strayBid, topGuess, type RoseOptions } from './roseReader.js';
import type { BotContext } from './types.js';

export type RoseLevel = 0 | 1 | 2;

/** How often the table is taken to seal something other than its natural bid: where the second paper test settled. */
export const ROSE_TABLE_STRAY = 0.4;
/** The habit a reader takes the table to have. A bench that seats a table of another habit says so here (bench/under-the-rose-rules.ts); nothing else moves it. */
export const roseTable = { stray: ROSE_TABLE_STRAY };

export interface LevelStyle {
  /** How often it seals a bid other than its natural one (with `cheap`: how often it does where it may). */
  readonly stray: number;
  /** Play-outs a candidate card. 0: the rule player. */
  readonly samples: number;
  /** How far past even money its surest read must be before it calls. Infinity: never. */
  readonly margin: number;
  /** How much of its chance it gives up to keep its number hidden. */
  readonly disguise: number;
  /** It seals an odd bid only where that gives up no more than this many points on average. */
  readonly cheap?: number;
}

export const ROSE_STYLES: readonly [LevelStyle, LevelStyle, LevelStyle] = [
  { stray: 0, samples: 0, margin: Infinity, disguise: 0 },
  { stray: 0, samples: 16, margin: 0.15, disguise: 0 },
  { stray: 0.7, samples: 24, margin: 0.05, disguise: 0.05, cheap: 3 },
];

/** Play-outs a bid when the natural bids are worked out. */
const BID_SAMPLES = 40;
/** The same in each guess at a deal with face-down cards. */
const GUESS_BID_SAMPLES = 16;
const READ: RoseOptions = ROSE_DEFAULTS;
/** In each guess at a deal with face-down cards: the play-outs behind a reading are shared out among the guesses. */
const READ_GUESS: RoseOptions = { ...ROSE_DEFAULTS, readSamples: Math.ceil(ROSE_DEFAULTS.readSamples / 3) };

// ─── The reading of a hand, kept between decisions ──────────────────────────

interface Step {
  /** The card played to reach this step (as a number), or -1 for the deal. */
  readonly card: number;
  /** Challenges folded into the belief so far. */
  readonly folded: number;
  readonly belief: RoseBelief;
}

/** One guess at the deal: every card back the bot cannot see stood in for by a card nobody has seen. */
interface World {
  readonly start: RosePos;
  readonly bids: RoseBids;
  steps: Step[];
  /** The card standing in for each seat's face-down one in this guess, or -1 where there is none (any more). */
  readonly stand: number[];
}

interface Reading {
  readonly worlds: World[];
  readonly seed: number;
  /** Each seat's cards as they were known when the reading was made. */
  readonly known: readonly ReadonlySet<number>[];
}

const readings = new Map<string, Reading>();
const KEEP = 16;
/** Guesses at the deal while a face-down card is still out. */
const WORLDS = 4;

const hashText = (text: string): number => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
};

/** The cards played so far, in order, as (seat, card number). */
function playsOf(state: HandState): { seat: SeatIndex; card: Card }[] {
  const out: { seat: SeatIndex; card: Card }[] = [];
  for (const t of state.completedTricks) for (const p of t.plays) out.push(p);
  if (state.phase.kind === 'playing') for (const p of state.phase.trick.plays) out.push(p);
  return out;
}

/** The suits each seat has failed to follow: a card it still holds face down is of none of them. */
function shownVoid(state: HandState, n: number): Set<string>[] {
  const out = Array.from({ length: n }, () => new Set<string>());
  const tricks = state.completedTricks.map((t) => t.plays);
  if (state.phase.kind === 'playing') tricks.push(state.phase.trick.plays);
  for (const plays of tricks) {
    const led = plays[0]?.card.suit;
    for (const p of plays) if (led !== undefined && p.card.suit !== led) out[p.seat]?.add(led);
  }
  return out;
}

/**
 * The reading for this deal as the bot sees it: found, or worked out. Where
 * every card is in view there is one world, the deal. Where another seat still
 * holds a card face down (a card back in `state.hands`), there are `WORLDS`
 * guesses, each with a card nobody has seen in that place: one the seat could
 * hold, given the suits it has failed to follow. When a seat plays its
 * face-down card every guess is put right and what was read before stands: a
 * reading is kept for the hand, by the reader's own cards.
 */
function readingOf({ state, def, seat }: Pick<BotContext, 'state' | 'def' | 'seat'>): Reading {
  const n = def.seatCount ?? 4;
  const plays = playsOf(state);
  const known: Card[][] = Array.from({ length: n }, (_, s) => (state.hands[s] ?? []).filter((c) => !isCardBack(c)));
  const backs = Array.from({ length: n }, (_, s) => (state.hands[s] ?? []).some(isCardBack));
  for (const p of plays) known[p.seat]?.push(p.card);
  const cards = known.map((h) => h.map(roseCard));
  const trump = state.trump.suit;
  if (trump === null) throw new Error('roseBot: no trump suit');
  const leader = plays[0]?.seat ?? def.firstLeader({ hands: state.hands, dealer: state.dealer, contract: null });
  const key = `${trump}|${leader}|${seat}|${(cards[seat] ?? []).slice().sort((a, b) => a - b).join(',')}`;
  const kept = readings.get(key);
  if (kept && sameHand(kept, cards, backs)) {
    // Most recently used last.
    readings.delete(key);
    readings.set(key, kept);
    return kept;
  }
  const seed = hashText(`${key}|${cards.map((h, s) => `${h.slice().sort((a, b) => a - b).join(',')}${backs[s] ? '+' : ''}`).join('|')}`);
  const hidden = backs.some(Boolean);
  const worlds: World[] = [];
  if (!hidden) {
    const start = rosePos(known, trump, leader);
    const bids = roseBids(start, BID_SAMPLES, mulberry32(seed), READ.eps);
    worlds.push({ start, bids, steps: [{ card: -1, folded: 0, belief: rosePrior(bids, roseTable.stray) }], stand: backs.map(() => -1) });
  } else {
    const seen = new Set<number>(cards.flat());
    const turned = state.trump.flippedCard;
    if (turned && !isCardBack(turned)) seen.add(roseCard(turned));
    const unseen: number[] = [];
    for (let c = 0; c < 52; c++) if (!seen.has(c)) unseen.push(c);
    const voids = shownVoid(state, n);
    const strength = (c: number): number => (ROSE_SUITS[(c / 13) | 0] === trump ? 13 : 0) + (c % 13);
    for (let w = 0; w < WORLDS; w++) {
      const rng = mulberry32((seed + Math.imul(w + 1, 40503)) >>> 0);
      const left = unseen.slice();
      const stand = backs.map(() => -1);
      const dealt = known.map((h, s) => {
        if (!backs[s]) return h;
        const could = left.filter((c) => !voids[s]!.has(ROSE_SUITS[(c / 13) | 0]!));
        // A seat chose its card, and the strongest is the usual choice: every other guess holds it to that.
        const top = w % 2 === 0 ? Math.max(-1, ...h.map((c) => strength(roseCard(c)))) : -1;
        const strong = could.filter((c) => strength(c) >= top);
        const fits = strong.length > 0 ? strong : could;
        const from = fits.length > 0 ? fits : left;
        const c = from[rng.nextInt(from.length)]!;
        left.splice(left.indexOf(c), 1);
        stand[s] = c;
        return [...h, { suit: ROSE_SUITS[(c / 13) | 0]!, rank: ((c % 13) + 2) as Card['rank'], id: `rose-guess-${c}` }];
      });
      const start = rosePos(dealt, trump, leader);
      const bids = roseBids(start, GUESS_BID_SAMPLES, rng, READ.eps);
      worlds.push({ start, bids, steps: [{ card: -1, folded: 0, belief: rosePrior(bids, roseTable.stray) }], stand });
    }
  }
  const r: Reading = { worlds, seed, known: cards.map((h) => new Set(h)) };
  readings.delete(key);
  readings.set(key, r);
  if (readings.size > KEEP) readings.delete(readings.keys().next().value!);
  return r;
}

const setCard = (p: RosePos, seat: number, c: number, on: boolean): void => {
  const k = seat * 4 + ((c / 13) | 0);
  p.hands[k] = on ? (p.hands[k] ?? 0) | (1 << (c % 13)) : (p.hands[k] ?? 0) & ~(1 << (c % 13));
};

/**
 * Is a kept reading still this hand's? Every card it knew is still known, and
 * a seat knows at most one card more: the face-down card it has since played,
 * which each guess is then put right by (a seat guessed to hold that card
 * takes the stand-in). A hand taken back to before such a play is read anew,
 * so nothing learnt from the play outlives it.
 */
function sameHand(r: Reading, cards: readonly (readonly number[])[], backs: readonly boolean[]): boolean {
  const shown: number[] = [];
  for (let s = 0; s < cards.length; s++) {
    const was = r.known[s];
    const now = cards[s]!;
    if (!was || now.length < was.size || now.length > was.size + 1) return false;
    let extra = -1;
    let old = 0;
    for (const c of now) {
      if (was.has(c)) old++;
      else extra = c;
    }
    if (old !== was.size) return false;
    const guessed = r.worlds[0]!.stand[s]! >= 0;
    // A card back the reading has no guess for, or a guess for a card already seen when it was made.
    if (backs[s] ? !guessed || extra >= 0 : now.length !== was.size && !guessed) return false;
    if (!backs[s] && guessed && extra < 0) return false;
    shown.push(extra);
  }
  shown.forEach((c, s) => {
    if (c < 0) return;
    for (const w of r.worlds) {
      const x = w.stand[s]!;
      if (x < 0) continue;
      if (x !== c) {
        for (let o = 0; o < cards.length; o++) {
          if (o !== s && w.stand[o] === c) {
            setCard(w.start, o, c, false);
            setCard(w.start, o, x, true);
            w.stand[o] = x;
          }
        }
        setCard(w.start, s, x, false);
        setCard(w.start, s, c, true);
      }
      w.stand[s] = -1;
    }
    (r.known[s] as Set<number>).add(c);
  });
  return true;
}

/** Fold a challenge into a belief: a right one opens the seal, a wrong one strikes its number. */
function fold(belief: RoseBelief, c: { target: SeatIndex; bid: number; right: boolean }): RoseBelief {
  const was = belief[c.target];
  if (!was) return belief;
  const left = 1 - (was[c.bid] ?? 0);
  const now = was.map((w, b) => (c.right ? (b === c.bid ? 1 : 0) : b === c.bid ? 0 : left > 0 ? w / left : 1 / (was.length - 1)));
  return belief.map((w, s) => (s === c.target ? now : w));
}

const average = (beliefs: readonly RoseBelief[]): RoseBelief =>
  beliefs.length === 1 ? beliefs[0]! : beliefs[0]!.map((w, s) => w.map((_, b) => beliefs.reduce((sum, x) => sum + (x[s]?.[b] ?? 0), 0) / beliefs.length));

/** The number most of the guesses agree on (the first of them, on a tie). */
function mostOften(xs: readonly number[]): number {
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
}

interface Seen {
  readonly pos: RosePos;
  readonly belief: RoseBelief;
  readonly bids: RoseBids;
}

/** The position now in every guess, what each believes of every seat's bid, and the table's belief: their average. */
function tableOf(ctx: Pick<BotContext, 'state' | 'def' | 'seat'>): { reading: Reading; seen: Seen[]; pos: RosePos; belief: RoseBelief } {
  const { state } = ctx;
  const reading = readingOf(ctx);
  const plays = playsOf(state);
  const challenges = state.challenges ?? [];
  const seen = reading.worlds.map((world, at): Seen => {
    const n = world.start.seats;
    const pos = cloneRose(world.start);
    // The challenges made by the lead to the trick play `k` belongs to (all of them, at the end).
    const dueBy = (k: number): number => challenges.filter((c) => c.trick <= Math.floor(k / n) + 1).length;
    let step = world.steps[0]!;
    for (let k = 0; k < plays.length; k++) {
      const card = roseCard(plays[k]!.card);
      const due = dueBy(k);
      const kept = world.steps[k + 1];
      if (kept && kept.card === card && kept.folded === due && world.steps[k] === step) {
        step = kept;
      } else {
        let belief = step.belief;
        for (let i = step.folded; i < due; i++) belief = fold(belief, challenges[i]!);
        belief = observe(belief, pos, card, reading.worlds.length > 1 ? READ_GUESS : READ, mulberry32((reading.seed ^ Math.imul(k + 1 + at * 97, 2654435761)) >>> 0));
        step = { card, folded: due, belief };
        world.steps.length = k + 1;
        world.steps.push(step);
      }
      rosePlayCard(pos, card);
    }
    let belief = step.belief;
    for (let i = step.folded; i < challenges.length; i++) belief = fold(belief, challenges[i]!);
    // A seal already broken is no longer a belief.
    state.bids.forEach((b, s) => {
      if (b !== null && s < n && state.hiddenBids?.[s as SeatIndex] === false) belief = fold(belief, { target: s as SeatIndex, bid: b, right: true });
    });
    return { pos, belief, bids: world.bids };
  });
  return { reading, seen, pos: seen[0]!.pos, belief: average(seen.map((x) => x.belief)) };
}

// ─── The three decisions ────────────────────────────────────────────────────

/** The bid to seal. */
export function roseBid(ctx: BotContext, level: RoseLevel, style: LevelStyle = ROSE_STYLES[level]): number {
  const { seen } = tableOf(ctx);
  // What making a bid pays: the def's own word where it gives one.
  const pays = (b: number): number => ctx.def.bidding?.payoff(b, b, ctx.state.houseRules) ?? ROSE_MADE + b;
  const natural = mostOften(seen.map((x) => x.bids.natural[ctx.seat] ?? 0));
  if (style.stray <= 0 || ctx.rng.next() >= style.stray) return natural;
  if (style.cheap !== undefined) {
    // An odd bid only where it gives up little: what each number is worth on average, over the guesses.
    const worthOf = (b: number): number => (b < 0 ? -Infinity : (seen.reduce((sum, x) => sum + (x.bids.rates[ctx.seat]?.[b] ?? 0), 0) / seen.length) * pays(b));
    const odd = worthOf(natural + 1) >= worthOf(natural - 1) ? natural + 1 : natural - 1;
    return worthOf(odd) >= worthOf(natural) - style.cheap ? odd : natural;
  }
  // The odd bid of a guess that agrees on the natural one.
  const from = seen.find((x) => x.bids.natural[ctx.seat] === natural) ?? seen[0]!;
  return strayBid(from.bids, ctx.seat, ctx.rng.next());
}

/** The card to play, from `legal`. */
export function rosePlay(ctx: BotContext, legal: readonly Card[], level: RoseLevel, style: LevelStyle = ROSE_STYLES[level]): Card {
  if (legal.length === 1) return legal[0]!;
  const { state, seat, rng } = ctx;
  const mine = state.bids[seat];
  const { pos, belief, seen } = tableOf(ctx);
  if (mine === null || pos.turn !== seat) return legal[0]!;
  const options = roseLegal(pos, seat);
  const back = (n: number): Card => legal.find((c) => roseCard(c) === n) ?? legal[0]!;
  if (style.samples === 0) return back(ruleCard(pos, mine, options));
  // Its own cards are the same in every guess, so the options are; each guess gets its share of the play-outs.
  const each = Math.ceil(style.samples / seen.length);
  const values = options.map(() => 0);
  for (const x of seen) cardValues(x.pos, mine, belief, each, rng, READ.eps, options).forEach((v, i) => (values[i]! += v / seen.length));
  let at = 0;
  values.forEach((v, i) => {
    if (v > values[at]!) at = i;
  });
  let pick = options[at]!;
  // Hiding the number: among cards worth about the same, the one that tells an onlooker least.
  if (style.disguise > 0 && state.hiddenBids?.[seat] !== false) {
    let shown = Infinity;
    values.forEach((v, i) => {
      if (v < values[at]! - style.disguise) return;
      const after = observe(belief, pos, options[i]!, READ, rng)[seat]?.[mine] ?? 0;
      if (after < shown) {
        shown = after;
        pick = options[i]!;
      }
    });
  }
  return back(pick);
}

/** The call to make now, or null: the sealed bid it is surest of, if that is far enough past even money. */
export function roseChallenge(ctx: BotContext, level: RoseLevel, style: LevelStyle = ROSE_STYLES[level]): { readonly target: SeatIndex; readonly bid: number } | null {
  const { state, def, seat } = ctx;
  if (!Number.isFinite(style.margin)) return null;
  const open = challengeOpen(def, state, seat);
  if (!open) return null;
  const { belief } = tableOf(ctx);
  // Nerve moves the line: a bold seat calls nearer even money, a careful one waits to be surer.
  const nerve = ctx.temperament?.nerve ?? 0;
  // Even money is where a call breaks even: half, when a call wins and loses the same stake.
  const odds = def.challenge?.odds?.(state);
  const even = odds ? odds.wrong / (odds.right + odds.wrong) : 0.5;
  let need = even + Math.max(0.01, style.margin - 0.05 * nerve);
  let best: { target: SeatIndex; bid: number } | null = null;
  for (const target of open.targets) {
    const w = belief[target];
    if (!w) continue;
    const guess = topGuess(w);
    if (guess.weight >= need) {
      need = guess.weight;
      best = { target, bid: guess.bid };
    }
  }
  return best;
}

/** What the table believes of each seat's bid now: for a view that shows the reading (and the tests). */
export function roseBelief(ctx: Pick<BotContext, 'state' | 'def' | 'seat'>): RoseBelief {
  return tableOf(ctx).belief;
}

/** Every seat's natural bid, from the open cards. */
export function roseNatural(ctx: Pick<BotContext, 'state' | 'def' | 'seat'>): readonly number[] {
  const worlds = readingOf(ctx).worlds;
  return worlds[0]!.bids.natural.map((_, s) => mostOften(worlds.map((w) => w.bids.natural[s] ?? 0)));
}
