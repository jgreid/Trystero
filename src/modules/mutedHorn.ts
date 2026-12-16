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
//   - 'hornOne'       Horn I must win a trick, and that trick must hold a
//                     letter (nobody owns it). The letter still has to go to
//                     its courier, so Horn I's holder has a letter to carry.
//   - 'bundle'        two cards of one suit in two hands: its owner must win
//                     the one trick that holds both.
//   - 'turnedUp'      a suit: the first card LED in it is turned up as a
//                     letter, and its owner must win that trick.
//   - 'deadDrop'      a named card must be thrown away: played to a trick led
//                     in another suit (nobody owns it).
//   - 'splitShift'    dealt in a pair, to two couriers: they must end the
//                     hand on the same number of tricks, and not on none.
//   - 'rollCall'      every courier must win at least one trick (the table's).
//   - 'whistle'       every letter (bundles and turned-up letters too) must
//                     be delivered within the first `value` tricks.
//   - 'smallChange'   some trick must be won by an Ace or a 2 (the table's).
//   - 'firstTrick'    its owner must win the first trick. The Postmaster,
//                     who leads it holding Horn IV, may not take this order.
//   - 'tail'          its owner must win the last trick, so the hand is
//                     played to the last card. Not the Postmaster's either.
// and two RULES OF THE NIGHT, which are never met, only kept or broken: they
// stand as long as the hand lasts and are done when every other order is.
//   - 'quietHorns'    no trick may be won by a Horn: so no Horn may be played,
//                     since the best Horn in a trick always takes it. The lots
//                     that use it never also run the hand to its last card.
//   - 'noRepeat'      nobody may win two tricks in a row.
// A lot may also deal its letters BLIND: each to a courier, unclaimed. A lie
// low in such a lot is dealt too, to a courier who holds no Horn.

import type { Card, Claim, CoopState, HandState, SeatIndex, Suit, Task, TaskMark } from '../core/types.js';
import { mulberry32 } from './prng.js';

export const HORN = 'horn' as const;
export const POSTMASTER_CARD_ID = 'horn-4';

export const isHorn = (card: Card): boolean => card.suit === HORN;

export type ExtraOrder = 'lieLow' | 'count' | 'handDelivery' | 'hornOne' | 'bundle' | 'turnedUp' | 'deadDrop' | 'splitShift' | 'rollCall' | 'smallChange' | 'firstTrick' | 'tail' | 'quietHorns' | 'noRepeat';

/** An order that is a letter to deliver: what the whistle times and Horn I may carry. */
export const isDelivery = (task: Task): boolean => task.kind === 'letter' || task.kind === 'bundle' || task.kind === 'turnedUp';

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
  /** The whistle: every letter must be delivered within this many tricks (at a table of four). */
  readonly whistle?: number;
  /** The whistle at a table of three or five, where the hand is longer or shorter. */
  readonly whistleAt?: Readonly<Partial<Record<3 | 5, number>>>;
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
 * A lot that has failed this many deals running is dealt with more postcards
 * until it clears: one more for each courier, two more in a shared pool, and
 * one for the table on a lot that allows none.
 */
export const RELIEF_AFTER = 3;

/**
 * What is different about tonight's postcards, in a sentence for the table
 * to read out with the lot; empty when they are as usual. Read from the dealt
 * state, so a house rule's allowance is said as it stands.
 */
export function postcardRuleText(coop: CoopState): string {
  const sent = coop.signals.reduce((n, list) => n + list.length, 0);
  const each = Math.max(0, ...coop.signalsLeft.map((left, seat) => left + (coop.signals[seat]?.length ?? 0)));
  if (each === 0) return 'No postcards this lot: nobody may show a card.';
  const says =
    coop.signalKind === 'count'
      ? 'This lot, your postcard shows one card and how many of that suit you hold. It does not say whether the card is your highest or lowest.'
      : coop.signalKind === 'card'
        ? 'This lot, your postcard shows one card and nothing else. It does not say whether the card is your highest or lowest.'
        : '';
  const shared = coop.signalPool !== undefined ? coop.signalPool + sent : undefined;
  // A lot dealt again with more postcards says why (RELIEF_AFTER).
  const lead = coop.relief ? 'Three deals of this lot have failed, so now' : 'This lot,';
  const pool = shared !== undefined ? `${lead} the whole table shares ${shared === 1 ? 'one postcard' : `${shared} postcards`}: once ${shared === 1 ? 'it is' : 'they are'} sent, nobody may send another.` : '';
  const more = shared === undefined && each > 1 ? `${lead} each player may send ${each === 2 ? 'two' : each === 3 ? 'three' : each} postcards.` : '';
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
  // The Postmaster leads the first trick holding Horn IV: the first trick and the last are for another
  // courier to win, unless every other courier lies low.
  const lying = (s: SeatIndex): boolean => owns(s).some((t) => t.kind === 'lieLow');
  const barred =
    (state.hands[seat] ?? []).some((c) => c.id === POSTMASTER_CARD_ID) && state.hands.some((h, s) => s !== seat && h.length > 0 && !lying(s as SeatIndex));
  // Horn I's courier must own a letter to carry one home under it: the last
  // one unclaimed is kept for them while they have none.
  const errand = coop.tasks.find((t) => t.kind === 'hornOne' && t.owner !== null);
  const kept =
    errand !== undefined && errand.owner !== seat && !owns(errand.owner!).some(isDelivery) && open.filter(({ t }) => isDelivery(t)).length === 1;
  const out: Claim[] = [];
  for (const { t, i } of open) {
    if (kept && isDelivery(t)) continue;
    if (t.kind === 'lieLow') {
      if (mine.length === 0) out.push({ task: i });
    } else if (mustLieLow) {
      continue;
    } else if (barred && (t.kind === 'firstTrick' || t.kind === 'tail')) {
      continue;
    } else if (t.kind === 'splitShift' && mine.some((m) => m.kind === 'splitShift')) {
      // The two halves of a split shift go to two couriers.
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
 * The same marks in their plainest form. Marks that leave the letters only
 * one order are one order however they are written: with three letters,
 * "first and last" and "No. 1, No. 2 and last" both mean first, second,
 * third; with two, "first", "last" and "No. 1, No. 2" all mean one before the
 * other. Such a set is dealt as what it is: numbered through from three
 * letters, one First with two, nothing with one. So a lot never looks like a
 * new kind of order when it is an old one. Marks that leave a choice (a First
 * and two free letters; No. 1 and No. 2 beside a free one) are returned as given.
 */
export function plainMarks(marks: readonly (TaskMark | undefined)[]): (TaskMark | undefined)[] {
  const n = marks.length;
  const first = marks.indexOf('first');
  const last = marks.indexOf('last');
  const chain = marks.map((m, i) => [m, i] as const).filter((e): e is readonly [number, number] => typeof e[0] === 'number').sort((a, b) => a[0] - b[0]).map((e) => e[1]);
  const free = marks.map((m, i) => (m === undefined ? i : -1)).filter((i) => i >= 0);
  // A chain of one is a free letter. The middle (all but the First and the Last) has one order when it is
  // a chain alone or a single free letter.
  const middle = chain.length >= 2 && free.length === 0 ? chain : chain.length + free.length <= 1 ? [...chain, ...free] : null;
  if (middle === null) return [...marks];
  const order = [...(first >= 0 ? [first] : []), ...middle, ...(last >= 0 ? [last] : [])];
  if (order.length !== n) return [...marks];
  const out: (TaskMark | undefined)[] = marks.map(() => undefined);
  if (n === 2) out[order[0]!] = 'first';
  else if (n >= 3) order.forEach((at, k) => (out[at] = k + 1));
  return out;
}

/**
 * The orders of `spec` for one deal. `inHands` are the cards actually dealt
 * (a dead letter is never named). `extraLetter` is the Expert level's one
 * letter more. `hands` are the hands by chair, when the caller knows them: a
 * bundle's two cards are then in two hands, and a blind lot's lie low goes to
 * a courier with no Horn.
 */
export function dealOrders(spec: LotSpec, deck: readonly Card[], inHands: readonly Card[], seats: number, extraLetter: boolean, hands?: readonly (readonly Card[])[]): Task[] {
  const rng = mulberry32(seedOf(deck));
  const holder = new Map<string, number>();
  hands?.forEach((h, s) => h.forEach((c) => holder.set(c.id, s)));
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
  const extras = (seats === 3 || seats === 5 ? spec.extrasAt?.[seats] : undefined) ?? spec.extras ?? [];
  // Horn I must win a trick that holds a letter, and one hand plays one card
  // to a trick: a night whose every letter lies beside Horn I cannot be won.
  const hornOneAt = extras.includes('hornOne') ? inHands.find((c) => isHorn(c) && c.rank === 1) : undefined;
  const beside = (c: Card): boolean => hornOneAt !== undefined && holder.has(c.id) && holder.get(c.id) === holder.get(hornOneAt.id);
  if (letters.length > 0 && letters.every(beside)) {
    const other = take(pool.filter((c) => !used.has(c.id) && fits(c) && holder.has(c.id) && !beside(c)));
    if (other) {
      used.delete(letters[letters.length - 1]!.id);
      used.add(other.id);
      letters[letters.length - 1] = other;
    }
  }
  const marks = plainMarks(letters.map((_, i) => spec.marks?.[i]));
  const tasks: Task[] = letters.map((card, i) => {
    const mark = marks[i];
    return { kind: 'letter', card, owner: null, claimable: true, status: 'open', ...(mark !== undefined ? { mark } : {}) };
  });
  for (const extra of extras) {
    if (extra === 'handDelivery') {
      // A middle card: it can win, but only with the table's help.
      const card = take(pool.filter((c) => !used.has(c.id) && c.rank >= 4 && c.rank <= 7));
      if (!card) continue;
      used.add(card.id);
      tasks.push({ kind: 'handDelivery', card, owner: null, claimable: false, status: 'open' });
    } else if (extra === 'hornOne') {
      const card = inHands.find((c) => isHorn(c) && c.rank === 1);
      // Dealt, in the open, to the courier who holds it: only that courier can
      // carry a letter home under it, so the table must know to leave them one.
      const at = card ? (holder.get(card.id) as SeatIndex | undefined) : undefined;
      if (card) tasks.push({ kind: 'hornOne', card, owner: at ?? null, claimable: false, status: 'open', ...(at !== undefined ? { held: true as const } : {}) });
    } else if (extra === 'bundle') {
      // Two cards of one suit, in two hands: one trick can hold both.
      const free = pool.filter((c) => !used.has(c.id));
      const pair = (a: Card, b: Card): boolean => a.suit === b.suit && a.id !== b.id && (hands === undefined || holder.get(a.id) !== holder.get(b.id));
      const card = take(free.filter((c) => free.some((o) => pair(c, o))));
      const also = card && take(free.filter((o) => pair(card, o)));
      if (!card || !also) continue;
      used.add(card.id);
      used.add(also.id);
      tasks.push({ kind: 'bundle', card, also, owner: null, claimable: true, status: 'open' });
    } else if (extra === 'deadDrop') {
      // High enough that it would rather win than be thrown away.
      const card = take(pool.filter((c) => !used.has(c.id) && c.rank >= 6));
      if (!card) continue;
      used.add(card.id);
      tasks.push({ kind: 'deadDrop', card, owner: null, claimable: false, status: 'open' });
    } else if (extra === 'splitShift') {
      tasks.push({ kind: extra, owner: null, claimable: true, status: 'open' }, { kind: extra, owner: null, claimable: true, status: 'open' });
    } else if (extra === 'rollCall') {
      tasks.push({ kind: extra, owner: null, claimable: false, status: 'open' });
    } else if (extra === 'turnedUp') {
      // A suit no other order names, when there is one.
      const suits = [...new Set(pool.map((c) => c.suit))].sort();
      const named = new Set(tasks.flatMap((t) => [t.card?.suit, t.suit]));
      const clean = suits.filter((s) => !named.has(s));
      const from = clean.length > 0 ? clean : suits;
      const suit = from[rng.nextInt(Math.max(1, from.length))] as Suit | undefined;
      if (suit !== undefined) tasks.push({ kind: 'turnedUp', suit, owner: null, claimable: true, status: 'open' });
    } else if (extra === 'smallChange' || extra === 'quietHorns' || extra === 'noRepeat') {
      tasks.push({ kind: extra, owner: null, claimable: false, status: 'open' });
    } else {
      tasks.push({ kind: extra, owner: null, claimable: true, status: 'open' });
    }
  }
  const whistle = (seats === 3 || seats === 5 ? spec.whistleAt?.[seats] : undefined) ?? spec.whistle;
  if (whistle !== undefined && tasks.some(isDelivery)) tasks.push({ kind: 'whistle', value: whistle, owner: null, claimable: false, status: 'open' });
  if (spec.blind) {
    // Dealt round the table from a courier the pack picks. A lie low is dealt too: to a courier
    // with no Horn (a Horn can be forced to win), or failing that to whoever holds the least of them.
    const picked = rng.nextInt(seats);
    const chairs = hands ? hands.map((h, s) => (h.length > 0 ? s : -1)).filter((s) => s >= 0) : Array.from({ length: seats }, (_, s) => s);
    const weight = (s: number): number => (hands?.[s] ?? []).reduce((w, c) => w + (isHorn(c) ? 10 ** c.rank : 0), 0);
    const quiet = [...chairs].sort((a, b) => weight(a) - weight(b) || ((a - picked + 97 * seats) % seats) - ((b - picked + 97 * seats) % seats));
    const low: number[] = [];
    const out = tasks.map((t) => {
      if (t.kind !== 'lieLow' || hands === undefined || low.length >= chairs.length - 1) return t;
      const seat = quiet[low.length]!;
      low.push(seat);
      return { ...t, owner: seat as SeatIndex, claimable: false };
    });
    const lieLows = out.filter((t) => t.kind === 'lieLow').length;
    const start = chairs.indexOf(picked) >= 0 ? chairs.indexOf(picked) : 0;
    const round = [...chairs.slice(start), ...chairs.slice(0, start)].filter((s) => !low.includes(s));
    const carriers = Math.max(1, hands === undefined ? round.length - lieLows : round.length);
    let k = 0;
    return out.map((t) => (t.kind === 'letter' ? { ...t, owner: round[k++ % carriers]! as SeatIndex, claimable: false } : t));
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
  const couriers = state.hands.map((h, s) => s).filter((s) => (state.hands[s]?.length ?? 0) > 0 || tricks.some((t) => t.plays.some((p) => p.seat === s)));
  const firstWin = (seat: SeatIndex): number => tricks.findIndex((t) => t.winner === seat);
  const inPlay = new Set<Suit | undefined>(state.hands.flatMap((h) => h.map((c) => c.suit)));
  if (state.phase.kind === 'playing') for (const p of state.phase.trick.plays) inPlay.add(p.card.suit);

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
      case 'bundle': {
        const a = task.card ? fell.get(task.card.id) : undefined;
        const b = task.also ? fell.get(task.also.id) : undefined;
        if ((!a && !b) || task.owner === null) return reopen(task);
        if (!a || !b || a.at !== b.at) return settle(task, 'failed', Math.min(a?.at ?? Infinity, b?.at ?? Infinity));
        return settle(task, a.winner === task.owner ? 'done' : 'failed', a.at);
      }
      case 'turnedUp': {
        const { card: _was, ...bare } = task;
        const at = tricks.findIndex((t) => t.plays[0]?.card.suit === task.suit);
        if (at >= 0 && task.owner !== null) return settle({ ...bare, card: tricks[at]!.plays[0]!.card }, tricks[at]!.winner === task.owner ? 'done' : 'failed', at);
        // Nobody holds a card of the suit any more: it can never be led.
        const gone = tricks.length > 0 && !inPlay.has(task.suit);
        return gone ? settle(bare, 'failed', tricks.length - 1) : reopen(bare);
      }
      case 'deadDrop': {
        const f = task.card ? fell.get(task.card.id) : undefined;
        if (!f) return reopen(task);
        return settle(task, tricks[f.at]!.plays[0]?.card.suit !== task.card?.suit ? 'done' : 'failed', f.at);
      }
      case 'splitShift': {
        const other = coop.tasks.find((o) => o.kind === 'splitShift' && o !== task);
        if (task.owner === null || !other || other.owner === null) return reopen(task);
        const a = won[task.owner] ?? 0;
        const b = won[other.owner] ?? 0;
        if (Math.abs(a - b) > left || (left === 0 && tricks.length > 0 && a === 0)) return settle(task, 'failed', Math.max(0, tricks.length - 1));
        return cardsOut && a === b ? settle(task, 'done', tricks.length - 1) : reopen(task);
      }
      case 'rollCall': {
        const idle = couriers.filter((s) => (won[s] ?? 0) === 0).length;
        if (idle === 0 && tricks.length > 0) return settle(task, 'done', tricks.length - 1);
        return idle > left ? settle(task, 'failed', Math.max(0, tricks.length - 1)) : reopen(task);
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

  // The whistle and Horn I, which read the letters as they now stand.
  const deliveries = tasks.filter(isDelivery);
  const carried = (at: number): boolean =>
    deliveries.some((d) => d.settledAt === at && d.status !== 'open' && tricks[at]!.plays.some((p) => p.card.id === d.card?.id || p.card.id === d.also?.id));
  tasks = tasks.map((task) => {
    if (task.kind === 'whistle') {
      const by = task.value ?? 0;
      const last = Math.max(0, ...deliveries.map((d) => d.settledAt ?? 0));
      if (deliveries.every((d) => d.status === 'done') && last < by) return settle(task, 'done', last);
      return tricks.length >= by ? settle(task, 'failed', Math.max(0, by - 1)) : reopen(task);
    }
    if (task.kind === 'hornOne') {
      const f = task.card ? fell.get(task.card.id) : undefined;
      if (f) return settle(task, f.won && carried(f.at) ? 'done' : 'failed', f.at);
      // Every letter has gone and Horn I carried none of them.
      return tricks.length > 0 && deliveries.every((d) => d.status !== 'open') ? settle(task, 'failed', tricks.length - 1) : reopen(task);
    }
    return task;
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
