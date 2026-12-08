// Bridge card play that reads the auction: what each hidden hand showed.
//
// PIMC (bridgePlay.ts) imagines the hands it cannot see and solves each layout
// double dummy. The determinizer (modules/determinize.ts, game-agnostic) only
// knows hand sizes and shown-out voids, so on its own it happily seats the
// opening 1NT's 15 HCP with the opening leader. A human never does that: the
// auction says who holds what. This module turns the auction into per-seat
// constraints (the HCP range and suit lengths each seat's calls showed, read
// from the same explanations the bidder and the players see, `shownBy` in
// bridgeExplain.ts) and scores a sampled layout against them, so PIMC can keep
// the layouts that fit the bidding and drop the ones that do not.
//
// The scores are soft: a layout's violation is how far it falls outside every
// range, summed (HCP points + cards). PIMC keeps a layout with violation 0 and
// otherwise the best of several draws, so a human's off-system bid (or a
// psych) costs the bot a little precision, never a crash or a stalled search.

import { rankingOf } from '../core/types.js';
import type { AuctionPhase, BiddingAgreements, Call, Card, GameDef, HandState, Partnerships, PRNG, SeatedCall, SeatIndex, StandardSuit } from '../core/types.js';
import type { BotContext } from './types.js';
import { SEATS } from '../core/types.js';
import { determinize } from '../modules/determinize.js';
import { computeTableMemory } from '../modules/memory.js';
import { shownBy } from './bridgeExplain.js';

const SUITS4: readonly StandardSuit[] = ['clubs', 'diamonds', 'hearts', 'spades'];

/** What one seat's calls showed: an HCP range and per-suit length bounds of its ORIGINAL 13 cards. */
export interface SeatConstraint {
  readonly seat: SeatIndex;
  readonly hcp: readonly [number, number];
  readonly minLen: Readonly<Record<StandardSuit, number>>;
  readonly maxLen: Readonly<Record<StandardSuit, number>>;
}

const cardHcp = (c: Card): number => (c.rank === 14 ? 4 : c.rank === 13 ? 3 : c.rank === 12 ? 2 : c.rank === 11 ? 1 : 0);

/**
 * Constraints for every seat in `seats` whose calls showed anything (seats that
 * showed nothing are left out, so a constraint-free auction costs nothing).
 */
export function auctionConstraints(
  state: HandState,
  seats: readonly SeatIndex[],
  agreements: BiddingAgreements | undefined,
  partnerships: Partnerships,
): SeatConstraint[] {
  const calls = state.auctionRecord ?? [];
  if (calls.length === 0) return [];
  const out: SeatConstraint[] = [];
  for (const seat of seats) {
    const s = shownBy(calls, seat, agreements, partnerships);
    const informative = s.hcp[0] > 0 || s.hcp[1] < 37 || SUITS4.some((x) => s.len[x] > 0 || s.maxLen[x] < 13);
    if (informative) out.push({ seat, hcp: s.hcp, minLen: s.len, maxLen: s.maxLen });
  }
  return out;
}

/** The cards each seat has already played this hand (completed tricks and the trick in progress). */
export function playedBySeat(state: HandState): Card[][] {
  const played: Card[][] = SEATS.map(() => []);
  for (const t of state.completedTricks) for (const p of t.plays) played[p.seat]!.push(p.card);
  if (state.phase.kind === 'playing') for (const p of state.phase.trick.plays) played[p.seat]!.push(p.card);
  return played;
}

/**
 * How far a sampled layout falls outside the auction's constraints: for each
 * constrained seat, its original hand (cards now held in `world` plus the
 * cards it already played) is scored as HCP outside the range plus cards
 * outside each suit's length bounds. 0 = the layout fits the bidding.
 */
export function layoutViolation(world: HandState, played: readonly (readonly Card[])[], constraints: readonly SeatConstraint[]): number {
  let v = 0;
  for (const c of constraints) {
    const hand = [...world.hands[c.seat], ...(played[c.seat] ?? [])];
    let hcp = 0;
    const len: Record<StandardSuit, number> = { clubs: 0, diamonds: 0, hearts: 0, spades: 0 };
    for (const card of hand) {
      hcp += cardHcp(card);
      if (card.suit in len) len[card.suit as StandardSuit]++;
    }
    if (hcp < c.hcp[0]) v += c.hcp[0] - hcp;
    else if (hcp > c.hcp[1]) v += hcp - c.hcp[1];
    for (const s of SUITS4) {
      if (len[s] < c.minLen[s]) v += c.minLen[s] - len[s];
      else if (len[s] > c.maxLen[s]) v += len[s] - c.maxLen[s];
    }
  }
  return v;
}

/**
 * One imagined layout for PIMC. Blind determinization fits a typical auction
 * only ~5 % of the time, so this draws up to `draws` layouts and keeps the
 * closest, then repairs it: up to `repairs` random swaps of one card between
 * two hidden hands (never into a seat's known void), each kept when the layout
 * fits the bidding at least as well. Stops as soon as the layout fits. Null
 * when every draw hit infeasible void constraints.
 */
export function drawLayout(
  def: GameDef,
  state: HandState,
  seat: SeatIndex,
  rng: PRNG,
  constraints: readonly SeatConstraint[],
  played: readonly (readonly Card[])[],
  draws: number,
  hidden: readonly SeatIndex[] = [],
  repairs = 0,
): HandState | null {
  let world: HandState | null = null;
  let best = Infinity;
  const n = constraints.length > 0 ? Math.max(1, draws) : 1;
  for (let d = 0; d < n && best > 0; d++) {
    let w: HandState;
    try {
      w = determinize(def, state, seat, rng);
    } catch {
      continue; // infeasible void constraints: skip this draw
    }
    const v = constraints.length > 0 ? layoutViolation(w, played, constraints) : 0;
    if (v < best) [world, best] = [w, v];
  }
  if (!world || best === 0 || repairs <= 0 || hidden.length < 2) return world;

  const voids = computeTableMemory(state, rankingOf(def, state)).voids;
  const hands = world.hands.map((h) => [...h]);
  const view = (): HandState => ({ ...world!, hands: hands as unknown as HandState['hands'] });
  const voidIn = (s: SeatIndex, c: Card): boolean => c.suit in (voids[s] ?? {}) && voids[s]![c.suit as StandardSuit];
  for (let r = 0; r < repairs && best > 0; r++) {
    const a = hidden[rng.nextInt(hidden.length)]!;
    let b = hidden[rng.nextInt(hidden.length - 1)]!;
    if (b === a) b = hidden[hidden.length - 1]!;
    const ha = hands[a]!;
    const hb = hands[b]!;
    if (ha.length === 0 || hb.length === 0) continue;
    const i = rng.nextInt(ha.length);
    const j = rng.nextInt(hb.length);
    const ca = ha[i]!;
    const cb = hb[j]!;
    if (voidIn(b, ca) || voidIn(a, cb)) continue;
    ha[i] = cb;
    hb[j] = ca;
    const v = layoutViolation(view(), played, constraints);
    if (v <= best) best = v;
    else {
      ha[i] = ca;
      hb[j] = cb;
    }
  }
  return view();
}

// ── Re-bidding a layout ──────────────────────────────────────────────────────
// GIB's check (Ginsberg, JAIR 2001): keep a sampled deal only if the bidder
// would have made the same calls holding those cards. Ranges catch most of
// it; re-bidding also catches what a range cannot say (a hand that would have
// opened 1♠, not 1♥; a hand that would have overcalled but passed). It
// assumes the other seats bid like our bots, so it scores softly: the fewest
// mismatches wins, and a human's own style costs precision, not a stall.

type Bidder = (ctx: BotContext) => Call;

const sameCall = (a: Call, b: Call): boolean =>
  a.kind === b.kind && (a.kind !== 'bid' || (b.kind === 'bid' && a.level === b.level && a.strain === b.strain));

/** The auction phase as it stood when call `i` of `calls` was about to be made. */
function auctionPhaseAt(calls: readonly SeatedCall[], i: number): AuctionPhase {
  const prefix = calls.slice(0, i);
  let standingBid: AuctionPhase['standingBid'] = null;
  let doubling: AuctionPhase['doubling'] = 'none';
  let consecutivePasses = 0;
  for (const c of prefix) {
    if (c.call.kind === 'bid') {
      standingBid = { level: c.call.level, strain: c.call.strain, by: c.seat };
      doubling = 'none';
      consecutivePasses = 0;
    } else if (c.call.kind === 'double') {
      doubling = 'doubled';
      consecutivePasses = 0;
    } else if (c.call.kind === 'redouble') {
      doubling = 'redoubled';
      consecutivePasses = 0;
    } else consecutivePasses++;
  }
  return { kind: 'auction', toCall: calls[i]!.seat, calls: prefix, standingBid, doubling, consecutivePasses };
}

/**
 * How many of the `seats`' calls the bidder would NOT have made holding the
 * layout's cards (each seat's original hand: held now plus already played).
 */
export function rebidMismatches(
  def: GameDef,
  state: HandState,
  world: HandState,
  played: readonly (readonly Card[])[],
  seats: readonly SeatIndex[],
  bidder: Bidder,
  agreements: BiddingAgreements | undefined,
  rng: PRNG,
): number {
  const calls = state.auctionRecord ?? [];
  if (calls.length === 0) return 0;
  const hands = world.hands.map((h, s) => [...h, ...(played[s] ?? [])]) as unknown as HandState['hands'];
  let miss = 0;
  calls.forEach((c, i) => {
    if (!seats.includes(c.seat)) return;
    const auction: HandState = { ...state, hands, phase: auctionPhaseAt(calls, i) };
    let call: Call;
    try {
      call = bidder({ state: auction, def, seat: c.seat, rng, ...(agreements ? { agreements } : {}) });
    } catch {
      return; // a bidder that cannot answer this position says nothing about it
    }
    if (!sameCall(call, c.call)) miss++;
  });
  return miss;
}

/**
 * A layout that fits the auction's ranges (drawLayout) and, of up to
 * `attempts` such layouts, the one the bidder would most nearly have bid the
 * same way. Stops at the first layout with no mismatch.
 */
export function drawRebidLayout(
  def: GameDef,
  state: HandState,
  seat: SeatIndex,
  rng: PRNG,
  constraints: readonly SeatConstraint[],
  played: readonly (readonly Card[])[],
  hidden: readonly SeatIndex[],
  opts: { draws: number; repairs: number; attempts: number; bidder: Bidder; agreements?: BiddingAgreements | undefined },
): HandState | null {
  let best: HandState | null = null;
  let bestMiss = Infinity;
  const rebidSeats = hidden.filter((s) => (state.auctionRecord ?? []).some((c) => c.seat === s));
  for (let a = 0; a < Math.max(1, opts.attempts) && bestMiss > 0; a++) {
    const w = drawLayout(def, state, seat, rng, constraints, played, opts.draws, hidden, opts.repairs);
    if (!w) continue;
    const miss = rebidSeats.length > 0 ? rebidMismatches(def, state, w, played, rebidSeats, opts.bidder, opts.agreements, rng) : 0;
    if (miss < bestMiss) [best, bestMiss] = [w, miss];
  }
  return best;
}

// ── What the play says ───────────────────────────────────────────────────────
// Two inferences a strong human makes and PIMC alone does not, folded in as a
// likelihood per sampled layout (votes are weighted by it: importance
// sampling over the layouts drawn).
//
//   1. Restricted choice. A player holding equal honours (QJ, or KJ once the
//      Q is gone) picks among them at random, so having played one, a layout
//      where they held the other is less likely by the number of equals they
//      held: weight 1/k per honour play (Ten and up; spot cards are signals).
//   2. Defenders' signals (DEFENCE_SIGNALS below). The first time a defender
//      follows suit with a spot card that does not try to win: attitude on
//      partner's lead (highest spot = I like it: I hold the A, K or Q),
//      count on declarer's lead (highest spot = an even number). A layout where
//      the card played is not what that defender would have signalled with
//      those cards is down-weighted, not ruled out (a human may not signal).

/** Spot cards signal; a 9 or lower. */
export const isSpot = (c: Card): boolean => c.rank <= 9;

/** How a defender signals when following with a spot card that does not try to win. */
export const DEFENCE_SIGNALS = {
  /** Attitude on partner's lead: encourage (play high) holding one of these ranks in the suit. */
  attitudeHonours: [14, 13, 12] as readonly number[],
  /** Weight of a layout whose signal does not match the card played. */
  mismatchWeight: 0.3,
} as const;

/** True when a defender following suit to `leader`'s lead would play HIGH from these cards. */
export function signalsHigh(holding: readonly Card[], leader: SeatIndex, follower: SeatIndex, declarerSide: readonly SeatIndex[]): boolean {
  const partnerLed = !declarerSide.includes(leader) && leader !== follower;
  if (partnerLed) return holding.some((c) => DEFENCE_SIGNALS.attitudeHonours.includes(c.rank));
  return holding.length % 2 === 0; // count on declarer's lead: high-low with an even number
}

interface PlayEvent {
  readonly seat: SeatIndex;
  readonly card: Card;
  readonly leader: SeatIndex;
  readonly leadSuit: Card['suit'];
  /** Cards played before this one this hand (completed tricks and earlier in this trick), by id. */
  readonly before: ReadonlySet<string>;
  /** The same cards as `suit:rank` keys. */
  readonly goneKeys: ReadonlySet<string>;
  /** The trick's winning card so far, before this play. */
  readonly winning: Card | null;
}

function playEvents(state: HandState): PlayEvent[] {
  const out: PlayEvent[] = [];
  const seen = new Set<string>();
  const seenKeys = new Set<string>();
  const trump = state.trump.suit;
  const tricks = [...state.completedTricks.map((t) => t.plays), ...(state.phase.kind === 'playing' ? [state.phase.trick.plays] : [])];
  for (const plays of tricks) {
    const lead = plays[0];
    if (!lead) continue;
    let winning: Card | null = null;
    for (const p of plays) {
      out.push({ seat: p.seat, card: p.card, leader: lead.seat, leadSuit: lead.card.suit, before: new Set(seen), goneKeys: new Set(seenKeys), winning });
      seen.add(p.card.id);
      seenKeys.add(`${p.card.suit}:${p.card.rank}`);
      if (!winning || (p.card.suit === winning.suit && p.card.rank > winning.rank) || (p.card.suit === trump && winning.suit !== trump)) winning = p.card;
    }
  }
  return out;
}

/**
 * The likelihood of the play so far given a layout, relative to other
 * layouts (only the `seats`' plays are scored: the hands whose cards differ
 * between layouts). 1 = nothing says otherwise.
 */
export function playLikelihood(
  state: HandState,
  world: HandState,
  played: readonly (readonly Card[])[],
  seats: readonly SeatIndex[],
): number {
  const contract = state.contract;
  if (!contract) return 1;
  const declarerSide: SeatIndex[] = [contract.declarer, contract.dummy];
  const original = world.hands.map((h, s) => [...h, ...(played[s] ?? [])]);
  const signalled = new Set<string>(); // `${seat}:${suit}`: only a defender's first spot follow in a suit signals
  let w = 1;
  for (const e of playEvents(state)) {
    if (!seats.includes(e.seat)) continue;
    const holding = original[e.seat]!.filter((c) => !e.before.has(c.id)); // what the seat held at that moment
    const suitNow = holding.filter((c) => c.suit === e.card.suit);
    if (e.card.rank >= 10) {
      // Restricted choice: equals = the touching cards held, counting cards already gone as touching.
      const isGoneOrHeld = (r: number): 'held' | 'gone' | 'out' => {
        if (suitNow.some((c) => c.rank === r)) return 'held';
        return e.goneKeys.has(`${e.card.suit}:${r}`) ? 'gone' : 'out';
      };
      let k = 1;
      for (const dir of [1, -1]) {
        for (let r = e.card.rank + dir; r >= 2 && r <= 14; r += dir) {
          const st = isGoneOrHeld(r);
          if (st === 'out') break;
          if (st === 'held') k++;
        }
      }
      w /= k;
      continue;
    }
    // Signals: a defender following suit with a spot card that does not try to win.
    if (declarerSide.includes(e.seat) || e.seat === e.leader || e.card.suit !== e.leadSuit) continue;
    const key = `${e.seat}:${e.card.suit}`;
    if (signalled.has(key)) continue;
    signalled.add(key);
    if (e.winning && e.card.suit === e.winning.suit && e.card.rank > e.winning.rank) continue; // tried to win
    const spots = suitNow.filter(isSpot);
    if (spots.length < 2) continue; // no choice, no signal
    const high = signalsHigh(suitNow, e.leader, e.seat, declarerSide);
    const want = high ? Math.max(...spots.map((c) => c.rank)) : Math.min(...spots.map((c) => c.rank));
    if (e.card.rank !== want) w *= DEFENCE_SIGNALS.mismatchWeight;
  }
  return w;
}
