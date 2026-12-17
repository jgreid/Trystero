// The Muted Horn's bots: a courier that plays to the table's orders.
//
// Two layers, both reading only what a courier at the table can see (its own
// hand, the orders and who took them, the postcards, the cards played):
//
//   - the RULES (`ordersCard`, `ordersClaim`, `ordersSignal`): who must win
//     this trick, and what that asks of me. The Tactician plays these. The
//     later circuits' orders are read too: quiet Horns, no two tricks running,
//     the first trick, the last, the small change, the bundle, the turned-up
//     letter, Horn I's errand, the dead drop and the roll call. The split
//     shift is kept level trick by trick; the whistle they leave to the search.
//   - the SEARCH (`searchCard`, `searchClaim`): deal the unseen cards a number
//     of ways that fit what is known (modules/determinize.ts reads the
//     postcards), play each choice out with the rules in every chair, and
//     keep the choice that clears the lot most often. A play-out that fails
//     is asked whether the deal could still be cleared by anyone
//     (mutedHornSolver.ts). The Forecaster and the Strategist play these.
//
// The play-outs put the same rules in every chair, so a search bot plans for
// partners who play as it would. Seated beside a partner who does not (a
// person, the Novice), its plans are worth less: lab/muted-horn.md measures
// that with a plain stand-in partner.
//
// A bot kit (botKits.ts): it knows this game's order kinds by name, so it is
// loaded only for a def with a `coop` protocol.

import type { Card, Claim, GameDef, HandState, SeatIndex, Task } from '../core/types.js';
import { playingSeats } from '../core/types.js';
import { applyMove } from '../core/engine.js';
import { determinize } from '../modules/determinize.js';
import { SMALL_CHANGE_RANK, isHorn, tricksBySeat, tricksLeft } from '../modules/mutedHorn.js';
import { simulateToScoring, type Policies } from '../modules/simulator.js';
import { OutOfBudget, solvePlay } from './mutedHornSolver.js';
import type { BotContext } from './types.js';

// ─── What a courier can see ─────────────────────────────────────────────────

interface View {
  readonly def: GameDef;
  readonly state: HandState;
  readonly me: SeatIndex;
  readonly hand: readonly Card[];
  readonly legal: readonly Card[];
  readonly tasks: readonly Task[];
  /** The open order that names each card (letters and the hand delivery). */
  readonly taskOf: ReadonlyMap<string, Task>;
  /** Who is known to hold a card: me, or a courier whose postcard shows it. */
  readonly holderOf: ReadonlyMap<string, SeatIndex>;
  /** `suit:rank` of every card I can account for: played, in my hand, shown on a postcard, set aside. */
  readonly seen: ReadonlySet<string>;
  readonly plays: readonly { readonly seat: SeatIndex; readonly card: Card }[];
  /** Couriers still to play to this trick after me. */
  readonly toCome: readonly SeatIndex[];
  readonly won: readonly number[];
  readonly left: number;
}

const key = (c: Card): string => `${c.suit}:${c.rank}`;
const power = (c: Card): number => (isHorn(c) ? 100 + c.rank : c.rank);
const lowest = (cards: readonly Card[]): Card => cards.reduce((a, c) => (power(c) < power(a) ? c : a));
const highest = (cards: readonly Card[]): Card => cards.reduce((a, c) => (power(c) > power(a) ? c : a));

/** Does `a` beat `b`, the best card of a trick led in `led`? */
const beats = (a: Card, b: Card, led: string): boolean =>
  isHorn(a) ? !isHorn(b) || a.rank > b.rank : !isHorn(b) && a.suit === led && (b.suit !== led || a.rank > b.rank);

function look(def: GameDef, state: HandState, me: SeatIndex, legal: readonly Card[]): View {
  const coop = state.coop;
  const tasks = coop?.tasks ?? [];
  const hand = state.hands[me] ?? [];
  const plays = state.phase.kind === 'playing' ? state.phase.trick.plays : [];
  const seen = new Set<string>();
  const gone = new Set<string>();
  for (const p of [...state.completedTricks.flatMap((t) => t.plays), ...plays]) {
    gone.add(p.card.id);
    seen.add(key(p.card));
  }
  for (const c of hand) seen.add(key(c));
  for (const c of coop?.aside ?? []) seen.add(key(c));
  const holderOf = new Map<string, SeatIndex>();
  (coop?.signals ?? []).forEach((sent, s) => {
    for (const sig of sent) {
      if (gone.has(sig.card.id)) continue;
      holderOf.set(sig.card.id, s as SeatIndex);
      seen.add(key(sig.card));
    }
  });
  for (const c of hand) holderOf.set(c.id, me);
  const taskOf = new Map<string, Task>();
  for (const t of tasks) {
    if (t.status !== 'open') continue;
    if (t.card) taskOf.set(t.card.id, t);
    if (t.also) taskOf.set(t.also.id, t);
  }
  const played = new Set(plays.map((p) => p.seat));
  const seats = playingSeats(def);
  const at = seats.indexOf(me);
  const toCome: SeatIndex[] = [];
  if (plays.length > 0) {
    for (let k = 1; k < seats.length; k++) {
      const s = seats[(at + k) % seats.length]!;
      if (!played.has(s)) toCome.push(s);
    }
  }
  return { def, state, me, hand, legal, tasks, taskOf, holderOf, seen, plays, toCome, won: tricksBySeat(state), left: tricksLeft(state) };
}

/** Cards of `card`'s suit that would beat it and that I cannot account for. */
function unseenAbove(v: View, card: Card): number {
  const top = isHorn(card) ? 4 : 9;
  let n = 0;
  for (let r = card.rank + 1; r <= top; r++) if (!v.seen.has(`${card.suit}:${r}`)) n++;
  return n;
}
const boss = (v: View, card: Card): boolean => unseenAbove(v, card) === 0;

const openLetters = (v: View): Task[] => v.tasks.filter((t) => t.kind === 'letter' && t.status === 'open');

/** May this letter be delivered now without breaking a postmark? */
function eligible(v: View, t: Task): boolean {
  const others = v.tasks.filter((o) => o.kind === 'letter' && o !== t);
  if (t.mark !== 'first' && others.some((o) => o.mark === 'first' && o.status === 'open')) return false;
  if (t.mark === 'last') return others.every((o) => o.status === 'done');
  if (typeof t.mark === 'number') {
    const n = t.mark;
    return !others.some((o) => typeof o.mark === 'number' && o.mark < n && o.status === 'open');
  }
  return true;
}

/** Is an order of this kind still open (for `owner`, when one is given)? */
const standing = (v: View, kind: string, owner?: SeatIndex): boolean => v.tasks.some((t) => t.kind === kind && t.status === 'open' && (owner === undefined || t.owner === owner));

/** The courier who took the trick before this one, while nobody may win two running. */
const justWon = (v: View): SeatIndex | null => (standing(v, 'noRepeat') ? (v.state.completedTricks[v.state.completedTricks.length - 1]?.winner ?? null) : null);

/** The open turned-up letter of a suit: the first card led in it is that letter. */
const turnsUp = (v: View, suit: string): Task | undefined => v.tasks.find((t) => t.kind === 'turnedUp' && t.status === 'open' && t.suit === suit);

/** The courier who must win this trick: the first, while that order is open, or one led in a suit whose letter is still to turn up. */
function mustWinNow(v: View): SeatIndex | null {
  const first = v.state.completedTricks.length === 0 ? (v.tasks.find((t) => t.kind === 'firstTrick' && t.status === 'open')?.owner ?? null) : null;
  if (first !== null) return first;
  const led = v.plays[0]?.card.suit;
  return led !== undefined ? (turnsUp(v, led)?.owner ?? null) : null;
}

/** A low card that would pay the small change if it took the trick. */
const isSmallChange = (c: Card): boolean => !isHorn(c) && c.rank <= SMALL_CHANGE_RANK;

/** How far a courier on a split shift is ahead of the other half (behind, when negative); null off the shift. */
function shiftLead(v: View, s: SeatIndex): number | null {
  const pair = v.tasks.filter((t) => t.kind === 'splitShift' && t.status === 'open');
  const other = pair.find((t) => t.owner !== s)?.owner;
  if (pair.length !== 2 || other === null || other === undefined || !pair.some((t) => t.owner === s)) return null;
  return (v.won[s] ?? 0) - (v.won[other] ?? 0);
}

/** A courier who must take no more tricks: lying low, a count already reached, ahead on a split shift, or the winner of the trick before while nobody may win two running. */
function avoids(v: View, s: SeatIndex): boolean {
  if (justWon(v) === s) return true;
  if ((shiftLead(v, s) ?? 0) > 0) return true;
  return v.tasks.some(
    (t) => t.owner === s && t.status === 'open' && (t.kind === 'lieLow' || (t.kind === 'count' && t.value !== undefined && (v.won[s] ?? 0) >= t.value)),
  );
}

/** Tricks a courier's count still asks for; one, while the roll is being called and they have none. */
function countNeed(v: View, s: SeatIndex): number {
  const t = v.tasks.find((o) => o.owner === s && o.kind === 'count' && o.status === 'open' && o.value !== undefined);
  if (t) return Math.max(0, (t.value ?? 0) - (v.won[s] ?? 0));
  // Behind on a split shift, or level with nothing yet: tricks to make up.
  const lead = shiftLead(v, s);
  if (lead !== null && (lead < 0 || (v.won[s] ?? 0) === 0)) return Math.max(1, -lead);
  return standing(v, 'rollCall') && (v.won[s] ?? 0) === 0 ? 1 : 0;
}

/** May `card` fall in a trick that `winner` takes? A named card only when that delivers it. */
function okHere(v: View, card: Card, winner: SeatIndex): boolean {
  const t = v.taskOf.get(card.id);
  if (!t) return true;
  if (t.kind === 'bundle') {
    // Both cards in the one trick: mine goes once the other is there, or while its holder has still to play.
    const other = t.card?.id === card.id ? t.also : t.card;
    if (t.owner !== winner || !other) return false;
    if (v.plays.some((p) => p.card.id === other.id)) return true;
    const holder = v.holderOf.get(other.id);
    return v.plays.length > 0 && !v.state.completedTricks.some((k) => k.plays.some((p) => p.card.id === other.id)) && (holder === undefined ? v.toCome.length > 0 : v.toCome.includes(holder));
  }
  return t.kind === 'letter' && t.owner === winner && eligible(v, t);
}
const fit = (v: View, cards: readonly Card[], winner: SeatIndex): readonly Card[] => {
  const plain = cards.filter((c) => !v.taskOf.has(c.id));
  if (plain.length > 0) return plain;
  const ok = cards.filter((c) => okHere(v, c, winner));
  return ok.length > 0 ? ok : cards;
};

/** Have I work to do that a lead helps: a letter of mine ready to deliver, or tricks to count? */
const wantsLead = (v: View): boolean => countNeed(v, v.me) > 0 || openLetters(v).some((t) => t.owner === v.me && eligible(v, t));

/**
 * Suits where a named card sits, as far as the table knows, with the courier
 * who has to win with it, and that courier is not me: every higher card of
 * the suit is in its way, so mine are best played out. Suit to the card's rank.
 */
function stripSuits(v: View): Map<string, number> {
  const out = new Map<string, number>();
  for (const t of v.tasks) {
    if (!t.card || t.status !== 'open') continue;
    const holder = v.holderOf.get(t.card.id);
    if (holder === undefined || holder === v.me) continue;
    if (t.kind === 'letter' ? holder === t.owner : t.kind === 'handDelivery') out.set(t.card.suit, Math.min(out.get(t.card.suit) ?? 99, t.card.rank));
  }
  return out;
}

// ─── The card ───────────────────────────────────────────────────────────────

function follow(v: View): Card {
  const { legal, me, plays } = v;
  const led = plays[0]!.card.suit;
  const best = plays.reduce((b, p) => (beats(p.card, b.card, led) ? p : b));
  const last = v.toCome.length === 0;
  const winners = legal.filter((c) => beats(c, best.card, led));
  const losers = legal.filter((c) => !beats(c, best.card, led));
  const busy = wantsLead(v) || openLetters(v).some((t) => t.owner === me);
  const iAvoid = avoids(v, me);
  /** A winning card: the cheapest when nobody can follow me, else one that should stand. */
  const win = (): Card => {
    const pool = fit(v, winners, me);
    if (last) return lowest(pool);
    const suit = pool.filter((c) => !isHorn(c));
    return suit.length > 0 ? highest(suit) : lowest(pool);
  };
  /** A card that leaves the trick with `winner`. */
  const duck = (winner: SeatIndex): Card => {
    if (losers.length === 0) return lowest(fit(v, winners, me));
    const pool = fit(v, losers, winner);
    return busy && !iAvoid ? lowest(pool) : highest(pool);
  };
  /** Will the best card so far stand against the couriers still to play? */
  const stands = last || boss(v, best.card);

  // A card to be thrown away, and a trick led in another suit: now.
  const drop = legal.find((c) => v.taskOf.get(c.id)?.kind === 'deadDrop' && c.suit !== led);
  if (drop) return drop;

  // A letter is already in the trick: its owner must take it.
  const inTrick = plays.map((p) => v.taskOf.get(p.card.id)).filter((t): t is Task => t !== undefined);
  const letter = inTrick.find((t) => t.kind === 'letter');
  if (letter && letter.owner !== null) {
    const owner = letter.owner;
    // Horn I has a letter to carry home: this one, when no Horn can follow it.
    const errand = owner === me ? winners.find((c) => v.taskOf.get(c.id)?.kind === 'hornOne') : undefined;
    if (errand && (last || boss(v, errand))) return errand;
    if (owner === me) return winners.length > 0 ? win() : lowest(fit(v, legal, best.seat));
    if (best.seat === owner) {
      // Add another letter of the same courier to the delivery when it is safe.
      const gifts = losers.filter((c) => okHere(v, c, owner) && v.taskOf.has(c.id));
      if (gifts.length > 0 && stands) return gifts[0]!;
      return duck(owner);
    }
    // The owner has still to play (or has lost it): stay as low as I can.
    return lowest(fit(v, losers.length > 0 ? losers : legal, owner));
  }
  // A hand delivery is winning: it must not be beaten.
  if (inTrick.some((t) => t.kind === 'handDelivery') && v.taskOf.get(best.card.id)?.kind === 'handDelivery') return duck(best.seat);

  // The first trick is somebody's to win.
  const opener = mustWinNow(v);
  if (opener !== null) {
    if (opener === me) return winners.length > 0 ? win() : lowest(fit(v, legal, best.seat));
    return best.seat === opener ? duck(opener) : lowest(fit(v, losers.length > 0 ? losers : legal, opener));
  }

  // An Ace or a 2 is winning and the table owes the small change: leave it be.
  if (standing(v, 'smallChange') && isSmallChange(best.card) && !avoids(v, best.seat)) return duck(best.seat);

  // I must take no trick.
  if (iAvoid) return duck(best.seat);

  // The courier winning so far owns a letter I hold: hand it over.
  const gifts = losers.filter((c) => v.taskOf.has(c.id) && okHere(v, c, best.seat));
  if (gifts.length > 0 && stands) return gifts[0]!;

  // My own letter, when it takes the trick and will stand.
  const mine = winners.filter((c) => v.taskOf.get(c.id)?.kind === 'letter' && okHere(v, c, me));
  const sure = mine.find((c) => last || (boss(v, c) && (c.suit === led || isHorn(c))));
  if (sure) return sure;
  // My own hand delivery, likewise.
  const carried = winners.find((c) => v.taskOf.get(c.id)?.kind === 'handDelivery' && (last || boss(v, c)));
  if (carried) return carried;

  // The courier winning so far must not win: take the trick from them.
  if (avoids(v, best.seat) && winners.length > 0) return win();

  // A count that needs every trick left.
  const need = countNeed(v, me);
  if (need > 0 && need >= v.left && winners.length > 0) return win();

  // Higher cards in the way of a card its courier must win with: play them out.
  const strip = stripSuits(v).get(led);
  if (strip !== undefined) {
    const above = legal.filter((c) => c.suit === led && c.rank > strip && !v.taskOf.has(c.id));
    if (above.length > 0) return highest(above);
  }

  // Work of my own that the lead would help.
  if (wantsLead(v) && winners.length > 0) {
    const pool = fit(v, winners, me);
    if (last) return lowest(pool);
    const good = pool.filter((c) => !isHorn(c) && unseenAbove(v, c) <= 1);
    if (good.length > 0) return highest(good);
  }
  return duck(best.seat);
}

function lead(v: View): Card {
  const { legal, me } = v;
  const plain = legal.filter((c) => !v.taskOf.has(c.id));
  const suits = plain.filter((c) => !isHorn(c));
  const base = suits.length > 0 ? suits : plain.length > 0 ? plain : legal;
  if (avoids(v, me)) return lowest(base);

  // The first trick is somebody's to win: mine with my best card, theirs with my least.
  const opener = mustWinNow(v);
  if (opener === me) return highest(plain.length > 0 ? plain : legal);
  if (opener !== null) return lowest(base);

  // A letter of mine still to turn up: lead its suit with a card nothing can beat.
  for (const t of v.tasks) {
    if (t.kind !== 'turnedUp' || t.status !== 'open' || t.owner !== me) continue;
    const top = plain.filter((c) => c.suit === t.suit && boss(v, c));
    if (top.length > 0) return highest(top);
  }

  const letters = openLetters(v).filter((t) => eligible(v, t));
  const mineHeld = letters.filter((t) => t.owner === me && t.card && v.holderOf.get(t.card.id) === me);
  const mineAway = letters.filter((t) => t.owner === me && t.card && v.holderOf.get(t.card.id) !== me);

  // My own letter, when nothing left can beat it in its suit.
  for (const t of mineHeld) if (boss(v, t.card!) && legal.some((c) => c.id === t.card!.id)) return t.card!;

  // A letter of mine in another hand: lead what its holder can put it under.
  for (const t of mineAway) {
    const over = legal.filter((c) => c.suit === t.card!.suit && c.rank > t.card!.rank && boss(v, c) && !v.taskOf.has(c.id));
    if (over.length > 0) return lowest(over);
  }
  if (mineAway.length > 0) {
    const horns = legal.filter((c) => isHorn(c) && boss(v, c));
    if (horns.length > 0) return highest(horns);
  }

  // My own letter with higher cards over it: play out the ones I hold.
  for (const t of mineHeld) {
    const over = legal.filter((c) => c.suit === t.card!.suit && c.rank > t.card!.rank && boss(v, c) && !v.taskOf.has(c.id));
    if (over.length > 0) return highest(over);
  }

  // Tricks to count: cash what is sure.
  if (countNeed(v, me) > 0) {
    const sure = plain.filter((c) => boss(v, c));
    if (sure.length > 0) return isHornOnly(sure) ? highest(sure) : highest(sure.filter((c) => !isHorn(c)));
  }

  // The small change: an Ace or a 2 that nothing left in its suit can beat.
  if (standing(v, 'smallChange')) {
    const coin = plain.filter((c) => isSmallChange(c) && boss(v, c));
    if (coin.length > 0) return coin[0]!;
  }

  // A hand delivery of mine: lead it once it is the best of its suit.
  const carried = legal.find((c) => v.taskOf.get(c.id)?.kind === 'handDelivery' && boss(v, c));
  if (carried) return carried;

  // Another courier's letter in my hand, and a low one: lead it to them when
  // they have shown a card that takes it, or it is so low most hands can.
  for (const t of letters) {
    if (t.owner === null || t.owner === me || !t.card || v.holderOf.get(t.card.id) !== me) continue;
    const card = t.card;
    if (!legal.some((c) => c.id === card.id)) continue;
    const shown = (v.state.coop?.signals[t.owner] ?? []).some((s) => s.card.suit === card.suit && s.card.rank > card.rank && v.holderOf.get(s.card.id) === t.owner);
    if (shown || card.rank <= 2) return card;
  }

  // Cards of mine in the way of a card its courier must win with.
  const strip = stripSuits(v);
  const inWay = plain.filter((c) => (strip.get(c.suit) ?? 99) < c.rank);
  if (inWay.length > 0) return highest(inWay);

  // Nothing of my own to do. Keep out of suits where a letter could be forced
  // into a trick its owner does not take.
  const risky = new Set<string | undefined>(openLetters(v).filter((t) => t.owner !== me || !eligible(v, t)).map((t) => t.card?.suit));
  for (const t of v.tasks) if (t.status === 'open' && (t.kind === 'turnedUp' || t.kind === 'bundle')) risky.add(t.kind === 'bundle' ? t.card?.suit : t.suit);
  const quiet = base.filter((c) => !risky.has(c.suit));
  const from = quiet.length > 0 ? quiet : base;
  // With a courier lying low, a high lead is one they can get under.
  const someoneLow = v.tasks.some((t) => t.kind === 'lieLow' && t.status === 'open' && t.owner !== me);
  return someoneLow || wantsLead(v) ? highest(from) : lowest(from);
}

const isHornOnly = (cards: readonly Card[]): boolean => cards.every(isHorn);

/** The rules' card. */
export function ordersCard(ctx: Pick<BotContext, 'def' | 'state' | 'seat'>, legal: readonly Card[]): Card {
  if (legal.length <= 1) return legal[0]!;
  const all = look(ctx.def, ctx.state, ctx.seat, legal);
  const v = { ...all, legal: allowed(all) };
  if (v.legal.length === 1) return v.legal[0]!;
  return v.plays.length === 0 ? lead(v) : follow(v);
}

/**
 * The legal cards the night's standing orders leave: no Horn while the Horns
 * must stay quiet (any Horn played takes its trick), and the courier who must
 * win the last trick keeps their best card for it.
 */
function allowed(v: View): readonly Card[] {
  let cards = v.legal;
  if (standing(v, 'quietHorns')) {
    const suits = cards.filter((c) => !isHorn(c));
    if (suits.length > 0) cards = suits;
  }
  if (standing(v, 'tail', v.me) && v.left > 1 && cards.length > 1) {
    const best = highest(v.hand);
    const rest = cards.filter((c) => c.id !== best.id);
    if (rest.length > 0) cards = rest;
  }
  return cards;
}

// ─── The claim ──────────────────────────────────────────────────────────────

/** Tricks this hand takes more or less whatever happens: the top Horns and the nines. */
function sureTricks(hand: readonly Card[]): number {
  const horns = new Set(hand.filter(isHorn).map((c) => c.rank));
  let n = 0;
  if (horns.has(4)) n += 1;
  if (horns.has(3)) n += horns.has(4) ? 1 : 0.6;
  if (horns.has(2)) n += horns.has(4) && horns.has(3) ? 1 : 0.3;
  for (const c of hand) if (!isHorn(c) && c.rank === 9) n += 0.7;
  return n;
}

/** How well this claim suits the hand: higher is better. */
function claimWorth(state: HandState, seat: SeatIndex, claim: Claim): number {
  const hand = state.hands[seat] ?? [];
  const task = state.coop?.tasks[claim.task];
  if (!task) return -99;
  const horns = hand.filter(isHorn);
  if (task.kind === 'lieLow') {
    let w = 2;
    for (const c of hand) w += isHorn(c) ? (c.rank === 4 ? -50 : -3) : c.rank >= 7 ? -1 : c.rank <= 2 ? 0.7 : 0;
    return w;
  }
  if (task.kind === 'count') {
    const letters = state.coop?.tasks.filter((t) => t.owner === seat && t.kind === 'letter').length ?? 0;
    const want = Math.max(1, letters, Math.round(sureTricks(hand)));
    return -1 - Math.abs((claim.value ?? 0) - want) * 3;
  }
  // The Postmaster, who may take neither, leads the first trick: a nine or a Horn takes it. A high Horn kept back takes the last.
  if (task.kind === 'firstTrick') return horns.some((c) => c.rank === 4) ? 6 : horns.length * 1.5 + hand.filter((c) => !isHorn(c) && c.rank >= 8).length - 3;
  if (task.kind === 'tail') return horns.some((c) => c.rank === 4) ? 4 : horns.some((c) => c.rank === 3) ? 1 : horns.length - 3;
  // A letter still to turn up: the suit's top cards, or a short suit and Horns to take it with.
  if (task.kind === 'turnedUp') {
    const suit = hand.filter((c) => c.suit === task.suit);
    return suit.some((c) => c.rank === 9) ? 3 : suit.some((c) => c.rank === 8) ? 1 : suit.length <= 1 ? horns.length - 1 : -2;
  }
  // A bundle: the suit's top card over both, or no card of the suit and a Horn.
  if (task.kind === 'bundle' && task.card && task.also) {
    const top = Math.max(task.card.rank, task.also.rank);
    const suit = hand.filter((c) => c.suit === task.card!.suit);
    return suit.some((c) => c.rank >= top) ? 2.5 : suit.length === 0 ? horns.length * 1.5 - 1 : -2;
  }
  const card = task.card;
  if (!card) return 0;
  const above = hand.filter((c) => c.suit === card.suit && c.rank > card.rank).length;
  // Horn I must carry a letter: its holder wants one in a suit they can run out of.
  const errand = state.coop?.tasks.some((t) => t.kind === 'hornOne') === true && horns.some((c) => c.rank === 1);
  if (errand && task.kind === 'letter' && !hand.some((c) => c.id === card.id) && !state.coop?.tasks.some((t) => t.owner === seat && t.kind === 'letter')) {
    return 4 - hand.filter((c) => c.suit === card.suit).length * 1.5;
  }
  if (hand.some((c) => c.id === card.id)) {
    // My own card: good when it is high, poor when it is low (another courier can take a low card off me far more easily than I can win with it).
    return (card.rank - 5) * 1.2 + above * 0.5 + horns.length * 0.3;
  }
  return above * 1.5 + horns.length * 0.8 - 1.5;
}

/** The rules' claim. */
export function ordersClaim(def: GameDef, state: HandState, seat: SeatIndex): Claim | null {
  const legal = def.coop?.claims(state, seat) ?? [];
  if (legal.length === 0) return null;
  return legal.reduce((a, c) => (claimWorth(state, seat, c) > claimWorth(state, seat, a) ? c : a));
}

// ─── The postcard ───────────────────────────────────────────────────────────

/**
 * The rules' postcard, sent before the first lead (a second one, where the
 * hand allows two, on the courier's turn in the first trick): another courier's letter
 * that I hold (its owner learns where it is), else my own letter when cards
 * stand over it (the table learns to play them out), else my best card over
 * a letter of mine in another hand (its holder learns it can be led to me),
 * else a hand delivery I hold. Nothing worth saying: keep it.
 */
export function ordersSignal(def: GameDef, state: HandState, seat: SeatIndex): Card | null {
  const coop = state.coop;
  if (!coop || (state.phase.kind !== 'briefing' && state.phase.kind !== 'playing')) return null;
  // During play only a second postcard goes (two each: Beginner, or a lot dealt with more), and only before the
  // courier's first card: the round before the lead asks each courier once.
  if (state.phase.kind === 'playing' && ((coop.signals[seat]?.length ?? 0) === 0 || state.completedTricks.length > 0)) return null;
  const can = def.coop?.signalable(state, seat) ?? [];
  if (can.length === 0) return null;
  const has = (c: Card | undefined): Card | undefined => (c ? can.find((x) => x.id === c.id) : undefined);
  const shownAlready = new Set(coop.signals.flat().map((s) => s.card.id));
  const letters = coop.tasks.filter((t) => t.kind === 'letter' && t.status === 'open' && t.card && !shownAlready.has(t.card.id));
  const rank = (t: Task): number => (t.mark === 'first' ? 0 : typeof t.mark === 'number' ? t.mark : t.mark === 'last' ? 9 : 5);
  const others = letters.filter((t) => t.owner !== seat && has(t.card)).sort((a, b) => rank(a) - rank(b));
  if (others.length > 0) return has(others[0]!.card)!;
  // The table shares its postcards: only the first kind is worth one.
  if (coop.signalPool !== undefined) return null;
  const hand = state.hands[seat] ?? [];
  const mine = letters.filter((t) => t.owner === seat && has(t.card) && t.card!.rank < 9);
  if (mine.length > 0) return has(mine.sort((a, b) => rank(a) - rank(b))[0]!.card)!;
  for (const t of coop.tasks) {
    if (t.kind !== 'letter' || t.owner !== seat || !t.card || hand.some((c) => c.id === t.card!.id)) continue;
    const over = can.filter((c) => c.suit === t.card!.suit && c.rank > t.card!.rank);
    if (over.length > 0) return highest(over);
  }
  const carried = coop.tasks.find((t) => t.kind === 'handDelivery' && has(t.card));
  return carried ? has(carried.card)! : null;
}

// ─── The search ─────────────────────────────────────────────────────────────

/** The rules in every chair, for a play-out. */
export function ordersPolicies(def: GameDef): Policies {
  return {
    play: (state, seat) => ordersCard({ def, state, seat }, def.legalMoves(state, seat)),
    claim: (state, seat) => ordersClaim(def, state, seat),
    signal: (state, seat) => ordersSignal(def, state, seat),
  };
}

/** A choice is kept over the rules' own only when it clears the lot this much more often. */
const MARGIN = 0.02;

/**
 * A play-out that fails says the RULES could not clear the lot from here, not
 * that nobody could: the rules are a plain player, and given every hand face
 * up they still clear only three deals in four of those that can be cleared
 * (lab/muted-horn.md). So a failed play-out is asked a second question: with
 * these hands, is there any line left at all (mutedHornSolver.ts)? A card
 * that keeps one is worth this share of a clear; a card that leaves none is
 * worth what its play-out scored. The solver stops at `SOLVER_NODES` (a
 * position it cannot settle in that is scored by its play-out alone), which
 * keeps a choice to a fraction of a second.
 */
const SOLVER_SHARE = 0.5;
const SOLVER_NODES = 4000;

/** 1 when the position still has a clearing line with every hand open, 0 when it has none, null when the solver could not say. */
function stillOpen(after: HandState, memo: Map<string, boolean>): number | null {
  if (after.phase.kind !== 'playing') return null;
  try {
    return solvePlay(after, SOLVER_NODES, memo).clears ? 1 : 0;
  } catch (e) {
    if (e instanceof OutOfBudget) return null;
    throw e;
  }
}

function worldsFor(ctx: BotContext, n: number): HandState[] {
  const out: HandState[] = [];
  for (let i = 0; i < n; i++) {
    try {
      out.push(determinize(ctx.def, ctx.state, ctx.seat, ctx.rng));
    } catch {
      // A deal that fits nothing known could not be found this time: one sample fewer.
    }
  }
  return out;
}

function reward(def: GameDef, end: HandState, seat: SeatIndex): number {
  return def.botHints.seatReward ? def.botHints.seatReward(end, seat) : end.coop?.result === 'won' ? 1 : 0;
}

/** The best of `options` over `worlds`, keeping `preferred` unless another beats it by the margin. */
function bestOf<T>(ctx: BotContext, worlds: readonly HandState[], options: readonly T[], preferred: number, apply: (world: HandState, option: T) => HandState): T {
  const policies = ordersPolicies(ctx.def);
  const sum = options.map(() => 0);
  const n = options.map(() => 0);
  for (const w of worlds) {
    // What the solver proves of one deal holds for every choice tried on it.
    const memo = new Map<string, boolean>();
    options.forEach((option, i) => {
      try {
        const after = apply(w, option);
        const played = reward(ctx.def, simulateToScoring(ctx.def, after, policies), ctx.seat);
        const open = played < 1 ? stillOpen(after, memo) : null;
        sum[i]! += open === null ? played : SOLVER_SHARE * open + (1 - SOLVER_SHARE) * played;
        n[i]!++;
      } catch {
        // A play-out the engine refused counts for nothing either way.
      }
    });
  }
  const mean = options.map((_, i) => (n[i]! > 0 ? sum[i]! / n[i]! : -1));
  let best = preferred;
  mean.forEach((m, i) => {
    if (m > mean[best]! + (best === preferred ? MARGIN : 0)) best = i;
  });
  return options[best]!;
}

/** The searched card: each legal card played out over `samples` deals of the unseen cards. */
export function searchCard(ctx: BotContext, legal: readonly Card[], samples: number): Card {
  const rules = ordersCard(ctx, legal);
  if (legal.length <= 1) return rules;
  const worlds = worldsFor(ctx, samples);
  if (worlds.length === 0) return rules;
  const seat = ctx.seat;
  return bestOf(ctx, worlds, legal, Math.max(0, legal.findIndex((c) => c.id === rules.id)), (w, card) => applyMove(ctx.def, w, { kind: 'play', seat, card }));
}

/** The searched claim: the rules' claim and its nearest rivals, played out. */
export function searchClaim(ctx: BotContext, samples: number): Claim | null {
  const { def, state, seat } = ctx;
  const rules = ordersClaim(def, state, seat);
  const legal = def.coop?.claims(state, seat) ?? [];
  if (!rules || legal.length <= 1) return rules;
  // Every order on offer, and for a count the numbers beside the rules' own.
  const ruleValue = legal.filter((c) => c.value !== undefined).reduce<Claim | null>((a, c) => (a === null || claimWorth(state, seat, c) > claimWorth(state, seat, a) ? c : a), null)?.value;
  const options = legal.filter((c) => c.value === undefined || ruleValue === undefined || Math.abs(c.value - ruleValue) <= 1);
  const worlds = worldsFor(ctx, samples);
  if (worlds.length === 0) return rules;
  const preferred = Math.max(0, options.findIndex((c) => c.task === rules.task && c.value === rules.value));
  return bestOf(ctx, worlds, options, preferred, (w, claim) => applyMove(def, w, { kind: 'claim', seat, ...claim }));
}
