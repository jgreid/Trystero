// The Muted Horn: the rules of its orders.
//
// A co-operative trick-taker for three to five couriers. Each hand is one lot
// of the campaign: a set of ORDERS (the engine's `Task`s) that the whole table
// must meet. This module deals a lot's orders from its spec and judges them
// after every trick; the def (games/mutedHorn.ts) wires it to the engine.
//
// Order kinds (`Task.kind`):
//   - 'letter'        a suit card; its owner must win the trick that holds it.
//                     A postmark (`Task.mark`) fixes where it falls among the
//                     deliveries: First, Last, or numbered in order.
//   - 'lieLow'        its owner must win no trick at all.
//   - 'count'         its owner names a number with the claim and must win
//                     exactly that many tricks.
//   - 'handDelivery'  a named card must itself win a trick (nobody owns it).
//                     Circuit 6 names Horn I this way.
//   - 'smallChange'   some trick must be won by an Ace or a 2 (the table's).
//   - 'firstTrick'    its owner must win the first trick.
//   - 'tail'          its owner must win the last trick, so the hand is
//                     played to the last card.
// and two RULES OF THE NIGHT, which are never met, only kept or broken: they
// stand as long as the hand lasts and are done when every other order is.
//   - 'quietHorns'    no trick may be won by a Horn: so no Horn may be played,
//                     since the best Horn in a trick always takes it. The lots
//                     that use it never also run the hand to its last card.
//   - 'noRepeat'      nobody may win two tricks in a row.
// A lot may also deal its letters BLIND: each to a courier, unclaimed.

import type { Card, Claim, CoopState, HandState, SeatIndex, Task, TaskMark } from '../core/types.js';
import { mulberry32 } from './prng.js';

export const HORN = 'horn' as const;
export const POSTMASTER_CARD_ID = 'horn-4';

export const isHorn = (card: Card): boolean => card.suit === HORN;

export type ExtraOrder = 'lieLow' | 'count' | 'handDelivery' | 'hornOne' | 'smallChange' | 'firstTrick' | 'tail' | 'quietHorns' | 'noRepeat';

/** A rule of the night: kept or broken, never delivered. */
export const isStanding = (task: Task): boolean => task.kind === 'quietHorns' || task.kind === 'noRepeat';

/** The rank an Ace or a 2 pays the small change with. */
export const SMALL_CHANGE_RANK = 2;

/** One lot of the campaign: what the table must do, and the text that goes with it. */
export interface LotSpec {
  readonly lot: number;
  readonly name: string;
  readonly text: string;
  /** Letters at a table of four. */
  readonly letters: number;
  /** Letters at a table of three or five, where the measured clear rate asks for another number. */
  readonly lettersAt?: Readonly<Partial<Record<3 | 5, number>>>;
  /** The extras at a table of three or five, where the lot's own measure too hard or too easy there. */
  readonly extrasAt?: Readonly<Partial<Record<3 | 5, readonly ExtraOrder[]>>>;
  /** Which cards the letters are drawn from: 7 and up, 3 and down, or any with the first an Ace. */
  readonly ranks?: 'high' | 'low' | 'oneAce';
  /** Postmarks, on the first letters turned up, in this order. */
  readonly marks?: readonly TaskMark[];
  readonly extras?: readonly ExtraOrder[];
  /** The letters are dealt to couriers, not claimed. */
  readonly blind?: true;
  /** The night's postcard rule, where it is not the usual one. */
  readonly postcards?: PostcardRule;
}

/**
 * What a postcard says and how many there are. Usual: one each, and the card
 * is marked as the sender's highest, lowest, only or a middle card of its suit.
 */
export interface PostcardRule {
  /** 'count': it says how many of the suit are held, in place of the mark. 'card': it shows the card alone. */
  readonly says?: PostcardSays;
  /** The whole table shares this many postcards (still no more than one each). */
  readonly shared?: number;
  /** No postcards at all. */
  readonly none?: true;
}

export type PostcardSays = 'tag' | 'count' | 'card';

/**
 * What is different about tonight's postcards, in a sentence for the table
 * to read out with the lot; empty when they are as usual. Read from the dealt
 * state, so a house rule's allowance is said as it stands.
 */
export function postcardRuleText(coop: CoopState): string {
  const sent = coop.signals.reduce((n, list) => n + list.length, 0);
  const each = Math.max(0, ...coop.signalsLeft.map((left, seat) => left + (coop.signals[seat]?.length ?? 0)));
  if (each === 0) return 'No postcards tonight.';
  const says =
    coop.signalKind === 'count'
      ? 'Tonight a postcard says how many cards of its suit you hold, not where the card stands.'
      : coop.signalKind === 'card'
        ? 'Tonight a postcard shows its card and nothing more.'
        : '';
  const shared = coop.signalPool !== undefined ? coop.signalPool + sent : undefined;
  const pool = shared !== undefined ? `Tonight the table has ${shared === 1 ? 'one postcard' : `${shared} postcards`} between it.` : '';
  const more = shared === undefined && each > 1 ? `Tonight every courier has ${each} postcards.` : '';
  return [says, pool, more].filter(Boolean).join(' ');
}

/**
 * The claims a seat may make. A courier who lies low takes no other order,
 * and lie low cannot be added to an order already held; so while a lie low
 * is still open, a free courier may not take anything else once the free
 * couriers after it are too few to cover the lie lows left.
 */
export function legalClaims(state: HandState, seat: SeatIndex): Claim[] {
  const coop = state.coop;
  if (!coop) return [];
  const owns = (s: SeatIndex): Task[] => coop.tasks.filter((t) => t.owner === s);
  const mine = owns(seat);
  if (mine.some((t) => t.kind === 'lieLow')) return [];
  const open = coop.tasks.map((t, i) => ({ t, i })).filter(({ t }) => t.claimable && t.owner === null && t.status === 'open');
  const lieLows = open.filter(({ t }) => t.kind === 'lieLow').length;
  const free = state.hands.map((h, s) => h.length > 0 && owns(s as SeatIndex).length === 0);
  const otherFree = free.filter((f, s) => f && s !== seat).length;
  const mustLieLow = mine.length === 0 && lieLows > otherFree;
  const most = Math.max(...state.hands.map((h) => h.length));
  const out: Claim[] = [];
  for (const { t, i } of open) {
    if (t.kind === 'lieLow') {
      if (mine.length === 0) out.push({ task: i });
    } else if (mustLieLow) {
      continue;
    } else if (t.kind === 'count') {
      for (let value = 1; value <= most; value++) out.push({ task: i, value });
    } else {
      out.push({ task: i });
    }
  }
  return out;
}

/** A stable seed from the dealt pack, so a lot's letters are random but a pure function of the deal. */
function seedOf(deck: readonly Card[]): number {
  let h = 2166136261;
  for (const c of deck) {
    for (let i = 0; i < c.id.length; i++) h = Math.imul(h ^ c.id.charCodeAt(i), 16777619);
  }
  return h >>> 0;
}

/**
 * The orders of `spec` for one deal. `inHands` are the cards actually dealt
 * (a dead letter is never named). `extraLetter` is the Expert level's one
 * letter more. `postmaster` is the courier who holds Horn IV, when the caller
 * knows the hands.
 */
export function dealOrders(spec: LotSpec, deck: readonly Card[], inHands: readonly Card[], seats: number, extraLetter: boolean, postmaster?: SeatIndex): Task[] {
  const rng = mulberry32(seedOf(deck));
  const pool = inHands.filter((c) => !isHorn(c));
  const take = (from: Card[]): Card | undefined => (from.length > 0 ? from.splice(rng.nextInt(from.length), 1)[0] : undefined);
  const base = (seats === 3 || seats === 5 ? spec.lettersAt?.[seats] : undefined) ?? spec.letters;
  const wanted = base + (extraLetter ? 1 : 0);
  const fits = (c: Card): boolean => (spec.ranks === 'high' ? c.rank >= 7 : spec.ranks === 'low' ? c.rank <= 3 : true);
  const letters: Card[] = [];
  const used = new Set<string>();
  const pick = (ok: (c: Card) => boolean): void => {
    const card = take(pool.filter((c) => !used.has(c.id) && ok(c)));
    if (card) {
      used.add(card.id);
      letters.push(card);
    }
  };
  if (spec.ranks === 'oneAce' && wanted > 0) pick((c) => c.rank === 1);
  while (letters.length < wanted) {
    const before = letters.length;
    pick(fits);
    if (letters.length === before) break;
  }
  const tasks: Task[] = letters.map((card, i) => {
    const mark = spec.marks?.[i];
    return { kind: 'letter', card, owner: null, claimable: true, status: 'open', ...(mark !== undefined ? { mark } : {}) };
  });
  for (const extra of (seats === 3 || seats === 5 ? spec.extrasAt?.[seats] : undefined) ?? spec.extras ?? []) {
    if (extra === 'handDelivery') {
      // A middle card: it can win, but only with the table's help.
      const card = take(pool.filter((c) => !used.has(c.id) && c.rank >= 4 && c.rank <= 7));
      if (!card) continue;
      used.add(card.id);
      tasks.push({ kind: 'handDelivery', card, owner: null, claimable: false, status: 'open' });
    } else if (extra === 'hornOne') {
      const card = inHands.find((c) => isHorn(c) && c.rank === 1);
      if (card) tasks.push({ kind: 'handDelivery', card, owner: null, claimable: false, status: 'open' });
    } else if (extra === 'smallChange' || extra === 'quietHorns' || extra === 'noRepeat') {
      tasks.push({ kind: extra, owner: null, claimable: false, status: 'open' });
    } else {
      tasks.push({ kind: extra, owner: null, claimable: true, status: 'open' });
    }
  }
  if (spec.blind) {
    // Dealt round the table from a courier the pack picks, leaving one courier free for each lie low.
    // The free courier has to lie low, and the Postmaster cannot (Horn IV wins the trick it is
    // played in), so with a lie low on the table the round starts at the Postmaster.
    const lieLows = tasks.filter((t) => t.kind === 'lieLow').length;
    const carriers = Math.max(1, seats - lieLows);
    const picked = rng.nextInt(seats);
    const from = lieLows > 0 && postmaster !== undefined ? postmaster : picked;
    let k = 0;
    return tasks.map((t) => (t.kind === 'letter' ? { ...t, owner: ((from + (k++ % carriers)) % seats) as SeatIndex, claimable: false } : t));
  }
  return tasks;
}

/** Tricks each seat has won so far. */
export function tricksBySeat(state: HandState): number[] {
  const won = state.hands.map(() => 0);
  for (const t of state.completedTricks) won[t.winner] = (won[t.winner] ?? 0) + 1;
  return won;
}

/** Tricks still to be played: the longest hand left. */
export const tricksLeft = (state: HandState): number => Math.max(...state.hands.map((h) => h.length));

/**
 * Every order's standing after the tricks played so far, and the hand's
 * result: lost as soon as one order has failed, won once all are met.
 * A pure function of the state, recomputed from the tricks each time.
 */
export function judgeOrders(state: HandState): CoopState {
  const coop = state.coop;
  if (!coop) throw new Error('judgeOrders: the hand carries no orders');
  const tricks = state.completedTricks;
  const won = tricksBySeat(state);
  const left = tricksLeft(state);
  const cardsOut = left === 0 && (state.phase.kind !== 'playing' || state.phase.trick.plays.length === 0) && tricks.length > 0;

  // Where each named card fell: the trick, and who won it.
  const fell = new Map<string, { at: number; winner: SeatIndex; won: boolean }>();
  tricks.forEach((t, at) => {
    const winning = t.plays.find((p) => p.seat === t.winner)?.card.id;
    for (const p of t.plays) fell.set(p.card.id, { at, winner: t.winner, won: winning === p.card.id });
  });
  const firstWin = (seat: SeatIndex): number => tricks.findIndex((t) => t.winner === seat);

  const settle = (task: Task, status: 'done' | 'failed', at: number): Task => ({ ...task, status, settledAt: at });
  const reopen = (task: Task): Task => {
    const { settledAt: _dropped, ...rest } = task;
    return { ...rest, status: 'open' };
  };

  // First pass: each order on its own.
  let tasks: Task[] = coop.tasks.map((task) => {
    switch (task.kind) {
      case 'letter': {
        const f = task.card ? fell.get(task.card.id) : undefined;
        if (!f || task.owner === null) return reopen(task);
        return settle(task, f.winner === task.owner ? 'done' : 'failed', f.at);
      }
      case 'handDelivery': {
        const f = task.card ? fell.get(task.card.id) : undefined;
        if (!f) return reopen(task);
        return settle(task, f.won ? 'done' : 'failed', f.at);
      }
      case 'lieLow': {
        if (task.owner === null) return reopen(task);
        const at = firstWin(task.owner);
        if (at >= 0) return settle(task, 'failed', at);
        return cardsOut ? settle(task, 'done', tricks.length - 1) : reopen(task);
      }
      case 'count': {
        if (task.owner === null || task.value === undefined) return reopen(task);
        const mine = won[task.owner] ?? 0;
        if (mine > task.value || mine + left < task.value) return settle(task, 'failed', Math.max(0, tricks.length - 1));
        return cardsOut ? settle(task, 'done', tricks.length - 1) : reopen(task);
      }
      case 'smallChange': {
        const at = tricks.findIndex((t) => t.plays.some((p) => p.seat === t.winner && !isHorn(p.card) && p.card.rank <= SMALL_CHANGE_RANK));
        if (at >= 0) return settle(task, 'done', at);
        return cardsOut ? settle(task, 'failed', tricks.length - 1) : reopen(task);
      }
      case 'firstTrick': {
        if (task.owner === null || tricks.length === 0) return reopen(task);
        return settle(task, tricks[0]!.winner === task.owner ? 'done' : 'failed', 0);
      }
      case 'tail': {
        if (task.owner === null || !cardsOut) return reopen(task);
        return settle(task, tricks[tricks.length - 1]!.winner === task.owner ? 'done' : 'failed', tricks.length - 1);
      }
      case 'quietHorns': {
        const at = tricks.findIndex((t) => t.plays.some((p) => p.seat === t.winner && isHorn(p.card)));
        return at >= 0 ? settle(task, 'failed', at) : reopen(task);
      }
      case 'noRepeat': {
        const at = tricks.findIndex((t, i) => i > 0 && tricks[i - 1]!.winner === t.winner);
        return at >= 0 ? settle(task, 'failed', at) : reopen(task);
      }
      default:
        return task;
    }
  });

  // Second pass: postmarks, which set the letters against each other.
  const letters = tasks.filter((t) => t.kind === 'letter');
  const deliveredAt = (t: Task): number => (t.status === 'open' ? Infinity : (t.settledAt ?? Infinity));
  tasks = tasks.map((task) => {
    if (task.kind !== 'letter' || task.mark === undefined || task.status === 'failed') return task;
    const mine = deliveredAt(task);
    const others = letters.filter((o) => o !== task && o.card?.id !== task.card?.id);
    let broken: number | null = null;
    if (task.mark === 'first') {
      const earlier = others.map(deliveredAt).filter((d) => d < mine);
      if (earlier.length > 0) broken = Math.min(...earlier);
    } else if (task.mark === 'last') {
      if (mine !== Infinity && others.some((o) => deliveredAt(o) > mine)) broken = mine;
    } else {
      const number = task.mark;
      const jumped = others.filter((o) => typeof o.mark === 'number' && o.mark > number && deliveredAt(o) < mine).map(deliveredAt);
      if (jumped.length > 0) broken = Math.min(...jumped);
    }
    return broken === null ? task : settle(task, 'failed', broken);
  });

  // Third pass: a rule of the night has been kept once everything else is done (or the cards are out).
  const restDone = tasks.every((t) => isStanding(t) || t.status === 'done');
  if (tasks.some((t) => t.status === 'failed') === false && (restDone || cardsOut)) {
    tasks = tasks.map((t) => (isStanding(t) && t.status === 'open' ? settle(t, 'done', Math.max(0, tricks.length - 1)) : t));
  }

  const lost = tasks.some((t) => t.status === 'failed');
  const allDone = tasks.every((t) => t.status === 'done');
  // Every card played with an order still open (it should not happen: every
  // named card is in a hand) counts against the table.
  const result = lost ? 'lost' : allDone ? 'won' : cardsOut ? 'lost' : 'open';
  return { ...coop, tasks, result };
}

/** What a postmark reads as. */
export const markText = (mark: TaskMark): string => (mark === 'first' ? 'First' : mark === 'last' ? 'Last' : `No. ${mark}`);
