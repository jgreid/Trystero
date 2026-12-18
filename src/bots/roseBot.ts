// Under the Rose at the table: the bots' bid, card and call.
//
// The paper tests' player and reader (rosePlay.ts, roseReader.ts) seated in a
// real chair. A bot is asked one decision at a time and remembers nothing, so
// each time it rebuilds the hand from what lies on the table: the deal (the
// cards still held plus the cards played), the natural bids anyone can work
// out from the open cards, and the public belief about every seat's sealed
// bid after each card played and each call made. That reading uses nothing a
// spectator could not see, and its random draws are seeded from the deal
// itself, so every seat reads the table the same way and a decision asked
// twice is answered alike. It is kept between decisions of one hand.
//
// What a bot knows beyond the public reading is its own bid, and only that:
// another seat's bid is read from `state.bids` only once its seal is broken
// (`hiddenBids`). tests/underTheRoseTable.test.ts holds every level to it.
//
// Three levels, by the chair's bot:
//   0 (Novice)      bids its natural number, plays by rule, never calls.
//   1 (Tactician)   bids its natural number, searches each card, calls when
//                   it is well past even money.
//   2 (Forecaster,  seals an odd bid some of the time, searches deeper, hides
//      Strategist)  its number among cards worth about the same, and calls
//                   nearer even money.
// The numbers are the paper tests' (lab/under-the-rose.md) and the Arena's.

import type { Card, HandState, SeatIndex } from '../core/types.js';
import { challengeOpen } from '../core/types.js';
import { mulberry32 } from '../modules/prng.js';
import { cardValues, cloneRose, roseBids, roseCard, roseLegal, rosePlayCard, rosePos, ruleCard, type RoseBelief, type RoseBids, type RosePos } from './rosePlay.js';
import { ROSE_DEFAULTS, observe, rosePrior, strayBid, topGuess, type RoseOptions } from './roseReader.js';
import type { BotContext } from './types.js';

export type RoseLevel = 0 | 1 | 2;

/** How often the table is taken to seal something other than its natural bid: where the second paper test settled. */
export const ROSE_TABLE_STRAY = 0.4;

interface LevelStyle {
  /** How often it seals a bid other than its natural one. */
  readonly stray: number;
  /** Play-outs a candidate card. 0: the rule player. */
  readonly samples: number;
  /** How far past even money its surest read must be before it calls. Infinity: never. */
  readonly margin: number;
  /** How much of its chance it gives up to keep its number hidden. */
  readonly disguise: number;
}

export const ROSE_STYLES: readonly [LevelStyle, LevelStyle, LevelStyle] = [
  { stray: 0, samples: 0, margin: Infinity, disguise: 0 },
  { stray: 0, samples: 16, margin: 0.15, disguise: 0 },
  { stray: ROSE_TABLE_STRAY, samples: 24, margin: 0.05, disguise: 0.05 },
];

/** Play-outs a bid when the natural bids are worked out. */
const BID_SAMPLES = 40;
const READ: RoseOptions = ROSE_DEFAULTS;

// ─── The public reading of a hand, kept between decisions ───────────────────

interface Step {
  /** The card played to reach this step (as a number), or -1 for the deal. */
  readonly card: number;
  /** Challenges folded into the belief so far. */
  readonly folded: number;
  readonly belief: RoseBelief;
}

interface Reading {
  readonly start: RosePos;
  readonly bids: RoseBids;
  readonly seed: number;
  steps: Step[];
}

const readings = new Map<string, Reading>();
const KEEP = 6;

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

/** The reading for this deal: found, or worked out from the open cards. */
function readingOf({ state, def }: Pick<BotContext, 'state' | 'def'>): Reading {
  const n = def.seatCount ?? 4;
  const plays = playsOf(state);
  const dealt: Card[][] = Array.from({ length: n }, (_, s) => [...(state.hands[s] ?? [])]);
  for (const p of plays) dealt[p.seat]?.push(p.card);
  const trump = state.trump.suit;
  if (trump === null) throw new Error('roseBot: no trump suit');
  const leader = plays[0]?.seat ?? def.firstLeader({ hands: state.hands, dealer: state.dealer, contract: null });
  const key = `${trump}|${leader}|${dealt.map((h) => h.map(roseCard).sort((a, b) => a - b).join(',')).join('|')}`;
  let r = readings.get(key);
  if (r) {
    // Most recently used last.
    readings.delete(key);
    readings.set(key, r);
    return r;
  }
  const seed = hashText(key);
  const start = rosePos(dealt, trump, leader);
  const bids = roseBids(start, BID_SAMPLES, mulberry32(seed), READ.eps);
  r = { start, bids, seed, steps: [{ card: -1, folded: 0, belief: rosePrior(bids, ROSE_TABLE_STRAY) }] };
  readings.set(key, r);
  if (readings.size > KEEP) readings.delete(readings.keys().next().value!);
  return r;
}

/** Fold a challenge into a belief: a right one opens the seal, a wrong one strikes its number. */
function fold(belief: RoseBelief, c: { target: SeatIndex; bid: number; right: boolean }): RoseBelief {
  const was = belief[c.target];
  if (!was) return belief;
  const left = 1 - (was[c.bid] ?? 0);
  const now = was.map((w, b) => (c.right ? (b === c.bid ? 1 : 0) : b === c.bid ? 0 : left > 0 ? w / left : 1 / (was.length - 1)));
  return belief.map((w, s) => (s === c.target ? now : w));
}

/** The position now and what the table believes of every seat's bid. */
function tableOf(ctx: Pick<BotContext, 'state' | 'def'>): { reading: Reading; pos: RosePos; belief: RoseBelief } {
  const { state } = ctx;
  const reading = readingOf(ctx);
  const plays = playsOf(state);
  const challenges = state.challenges ?? [];
  const n = reading.start.seats;
  const pos = cloneRose(reading.start);
  // The challenges made by the lead to the trick play `k` belongs to (all of them, at the end).
  const dueBy = (k: number): number => challenges.filter((c) => c.trick <= Math.floor(k / n) + 1).length;
  let step = reading.steps[0]!;
  for (let k = 0; k < plays.length; k++) {
    const card = roseCard(plays[k]!.card);
    const due = dueBy(k);
    const kept = reading.steps[k + 1];
    if (kept && kept.card === card && kept.folded === due && reading.steps[k] === step) {
      step = kept;
    } else {
      let belief = step.belief;
      for (let i = step.folded; i < due; i++) belief = fold(belief, challenges[i]!);
      belief = observe(belief, pos, card, READ, mulberry32((reading.seed ^ Math.imul(k + 1, 2654435761)) >>> 0));
      step = { card, folded: due, belief };
      reading.steps.length = k + 1;
      reading.steps.push(step);
    }
    rosePlayCard(pos, card);
  }
  let belief = step.belief;
  for (let i = step.folded; i < challenges.length; i++) belief = fold(belief, challenges[i]!);
  // A seal already broken is no longer a belief.
  state.bids.forEach((b, s) => {
    if (b !== null && s < n && state.hiddenBids?.[s as SeatIndex] === false) belief = fold(belief, { target: s as SeatIndex, bid: b, right: true });
  });
  return { reading, pos, belief };
}

// ─── The three decisions ────────────────────────────────────────────────────

/** The bid to seal. */
export function roseBid(ctx: BotContext, level: RoseLevel): number {
  const { reading } = tableOf(ctx);
  const style = ROSE_STYLES[level];
  const natural = reading.bids.natural[ctx.seat] ?? 0;
  if (style.stray <= 0 || ctx.rng.next() >= style.stray) return natural;
  return strayBid(reading.bids, ctx.seat, ctx.rng.next());
}

/** The card to play, from `legal`. */
export function rosePlay(ctx: BotContext, legal: readonly Card[], level: RoseLevel): Card {
  if (legal.length === 1) return legal[0]!;
  const { state, seat, rng } = ctx;
  const mine = state.bids[seat];
  const style = ROSE_STYLES[level];
  const { pos, belief } = tableOf(ctx);
  if (mine === null || pos.turn !== seat) return legal[0]!;
  const options = roseLegal(pos, seat);
  const back = (n: number): Card => legal.find((c) => roseCard(c) === n) ?? legal[0]!;
  if (style.samples === 0) return back(ruleCard(pos, mine, options));
  const values = cardValues(pos, mine, belief, style.samples, rng, READ.eps, options);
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
export function roseChallenge(ctx: BotContext, level: RoseLevel): { readonly target: SeatIndex; readonly bid: number } | null {
  const { state, def, seat } = ctx;
  const style = ROSE_STYLES[level];
  if (!Number.isFinite(style.margin)) return null;
  const open = challengeOpen(def, state, seat);
  if (!open) return null;
  const { belief } = tableOf(ctx);
  // Nerve moves the line: a bold seat calls nearer even money, a careful one waits to be surer.
  const nerve = ctx.temperament?.nerve ?? 0;
  let need = 0.5 + Math.max(0.01, style.margin - 0.05 * nerve);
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
export function roseBelief(ctx: Pick<BotContext, 'state' | 'def'>): RoseBelief {
  return tableOf(ctx).belief;
}

/** Every seat's natural bid, from the open cards. */
export function roseNatural(ctx: Pick<BotContext, 'state' | 'def'>): readonly number[] {
  return readingOf(ctx).bids.natural;
}
