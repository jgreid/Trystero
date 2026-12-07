// Pitch: the bid and the card play shared by every bot but Random (the
// Forecaster and Strategist search over it). Loaded as a bot kit (botKits.ts).
//
// The bid: for each suit the hand could pitch, the points the side expects to
// win (High, Low, Jack, Game), from the trumps held. A seat bids the least it
// legally can when its best suit expects that much; the constants are fitted
// from play (bench/pitch-calibrate.ts, lab/bot-experiments.md).
//
// The play is about the four points, not the tricks: bring the jack of trumps
// and the tens home, catch the other side's, and give a low trump to a trick
// your side is winning.

import type { Call, Card, Play, SeatIndex, StandardSuit, Suit } from '../core/types.js';
import { STANDARD_SUITS, partnerOf } from '../core/types.js';
import { protocolLegalCalls } from '../modules/auction.js';
import { LOW_TO_HOLDER, SMUDGE, gameValue } from '../modules/pitch.js';
import type { BotContext } from './types.js';

// ─── The bid ────────────────────────────────────────────────────────────────

export interface PitchBidParams {
  /** The estimate (`pitchExpectation`) a hand needs to bid 2, 3 and 4. */
  readonly need: readonly [number, number, number];
  /** Extra needed to take the bid away from partner. */
  readonly overPartner: number;
}
export const DEFAULT_PITCH_BID: PitchBidParams = { need: [1.4, 2.0, 2.7], overPartner: 0.5 };

/** The chance that none of the `higher` ranks above a card sits with the 12 cards the opponents hold (46 unseen). */
function noneWithOpponents(higher: number): number {
  let p = 1;
  for (let i = 0; i < higher; i++) p *= (34 - i) / (46 - i);
  return p;
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** The points the side expects when this hand pitches `suit`. */
export function pitchExpectation(hand: readonly Card[], suit: StandardSuit): number {
  const trumps = hand.filter((c) => c.suit === suit).sort((a, b) => b.rank - a.rank);
  const n = trumps.length;
  if (n === 0) return 0;
  const has = (rank: number) => trumps.some((c) => c.rank === rank);
  const top = trumps[0]!.rank;
  const bottom = trumps[n - 1]!.rank;
  const offAces = hand.filter((c) => c.suit !== suit && c.rank === 14).length;
  const tens = hand.filter((c) => c.rank === 10).length;

  const high = noneWithOpponents(14 - top);
  // Low goes to whoever wins it: holding the lowest helps a little, strong trumps catch it.
  const low = clamp(0.22 + 0.08 * (n - 2) + (has(14) ? 0.12 : 0) + (has(13) ? 0.06 : 0) + (bottom <= 3 ? 0.08 : 0), 0.05, 0.9);
  const jack = has(11)
    ? clamp(0.4 + 0.14 * (n - 1) + (has(14) ? 0.2 : 0) + (has(13) ? 0.08 : 0), 0, 0.97)
    : has(14)
      ? 0.24
      : has(13)
        ? 0.17
        : 0.1;
  const game = clamp(0.3 + 0.1 * (n - 2) + 0.07 * offAces + (has(14) ? 0.1 : 0) + (has(13) ? 0.05 : 0) + 0.03 * tens, 0.05, 0.92);
  return high + low + jack + game;
}

/** The suit this hand would pitch, and what it expects from it. */
export function bestPitch(hand: readonly Card[]): { readonly suit: StandardSuit; readonly expected: number } {
  let best: { suit: StandardSuit; expected: number } = { suit: 'spades', expected: -1 };
  for (const suit of STANDARD_SUITS) {
    const expected = pitchExpectation(hand, suit);
    if (expected > best.expected) best = { suit, expected };
  }
  return best;
}

/** A hand that can bid Smudge: the top trumps with the jack, and almost nothing else. */
function smudgeHand(hand: readonly Card[], suit: StandardSuit): boolean {
  const ranks = new Set(hand.filter((c) => c.suit === suit).map((c) => c.rank));
  if (!(ranks.has(14) && ranks.has(13) && ranks.has(12) && ranks.has(11))) return false;
  const offAces = hand.filter((c) => c.suit !== suit && c.rank === 14).length;
  return ranks.size + offAces >= 6 && ranks.size >= 5;
}

export function makePitchBidder(params: PitchBidParams = DEFAULT_PITCH_BID): (ctx: BotContext) => Call {
  return ({ state, def, seat }) => {
    const pass: Call = { kind: 'pass' };
    if (state.phase.kind !== 'auction' || !def.auction || !def.partnerships) return pass;
    const side = def.partnerships[0].includes(seat) ? 0 : 1;
    const legal = protocolLegalCalls(def.auction, state.phase, side, def.partnerships, state.houseRules);
    const bids = legal.filter((c): c is Extract<Call, { kind: 'bid' }> => c.kind === 'bid');
    const lowest = bids[0];
    if (!lowest) return pass;
    // The stuck dealer: the least it can bid.
    if (!legal.some((c) => c.kind === 'pass')) return lowest;
    const hand = state.hands[seat] ?? [];
    const { suit, expected } = bestPitch(hand);
    if (smudgeHand(hand, suit)) return bids[bids.length - 1]!;
    if (lowest.level >= SMUDGE) return pass;
    const partnerHolds = state.phase.standingBid?.by === partnerOf(seat);
    const need = params.need[lowest.level - 2]! + (partnerHolds ? params.overPartner : 0);
    return expected >= need ? lowest : pass;
  };
}

export const pitchCall: (ctx: BotContext) => Call = makePitchBidder();

// ─── The play ───────────────────────────────────────────────────────────────

/** A point (Jack or Low) on the Game scale, so one comparison weighs both. */
const POINT = 12;

const sameSide = (a: SeatIndex, b: SeatIndex) => a === b || partnerOf(a) === b;

/** Does `card` beat `best` in a trick led in `lead`? */
function beats(card: Card, best: Card, lead: Suit | null, trump: Suit | null): boolean {
  if (card.suit === best.suit) return card.rank > best.rank;
  if (card.suit === trump) return true;
  if (best.suit === trump) return false;
  return card.suit === lead && best.suit !== lead;
}

function currentWinner(plays: readonly Play[], lead: Suit | null, trump: Suit | null): Play | null {
  let best: Play | null = null;
  for (const p of plays) if (best === null || beats(p.card, best.card, lead, trump)) best = p;
  return best;
}

export function pitchCard(ctx: BotContext, legal: readonly Card[]): Card {
  const { state, seat } = ctx;
  const hand = state.hands[seat] ?? [];
  const first = legal[0]!;
  if (state.phase.kind !== 'playing') return first;
  const trump = state.trump.suit;
  const plays = state.phase.trick.plays;

  // The pitch itself: the best suit's highest trump that is not the jack or the ten.
  if (trump === null) {
    const { suit } = bestPitch(hand);
    const trumps = legal.filter((c) => c.suit === suit).sort((a, b) => b.rank - a.rank);
    return trumps.find((c) => c.rank !== 11 && c.rank !== 10) ?? trumps[0] ?? first;
  }

  const seen = new Set<string>();
  for (const t of state.completedTricks) for (const p of t.plays) seen.add(p.card.id);
  for (const p of plays) seen.add(p.card.id);
  for (const c of hand) seen.add(c.id);
  /** Cards of `suit` above `rank` that could still be in another hand. */
  const unseenAbove = (suit: Suit, rank: number): number => {
    let n = 0;
    for (let r = rank + 1; r <= 14; r++) if (!seen.has(`${suit}-${r}`)) n++;
    return n;
  };
  const unseenTrumps = unseenAbove(trump, 1);
  const lowCounts = state.houseRules?.[LOW_TO_HOLDER] !== true;
  /** What a card is worth to the side that wins the trick it is in. */
  const worth = (c: Card): number => {
    let v = gameValue(c);
    if (c.suit === trump) {
      if (c.rank === 11) v += POINT;
      if (lowCounts && c.rank <= 5) v += [POINT, 8, 5, 3][c.rank - 2]!;
    }
    return v;
  };
  /** What playing a card gives up, apart from its worth: a high trump is power. */
  const power = (c: Card): number => (c.suit === trump ? 2 + c.rank * 0.6 : c.rank * 0.05);
  const cheapest = (cards: readonly Card[]): Card =>
    [...cards].sort((a, b) => worth(a) + power(a) - (worth(b) + power(b)))[0] ?? first;
  const richest = (cards: readonly Card[]): Card =>
    [...cards].sort((a, b) => worth(b) - power(b) - (worth(a) - power(a)))[0] ?? first;

  // ── Leading ──
  if (plays.length === 0) {
    const myTrumps = legal.filter((c) => c.suit === trump).sort((a, b) => b.rank - a.rank);
    const topTrump = myTrumps[0];
    // The boss trump, while others may hold trumps: draw them, and the jack and the low with them.
    if (topTrump && unseenAbove(trump, topTrump.rank) === 0 && unseenTrumps > 0) return topTrump;
    // Trumps are gone: cash side-suit bosses, the richest first.
    if (unseenTrumps === 0) {
      const bosses = legal.filter((c) => c.suit !== trump && unseenAbove(c.suit, c.rank) === 0);
      if (bosses.length > 0) return richest(bosses);
    }
    // Otherwise give nothing away: a worthless side card, or failing that a worthless trump.
    const side = legal.filter((c) => c.suit !== trump);
    return cheapest(side.length > 0 ? side : legal);
  }

  // ── Following ──
  const lead = state.phase.trick.leadSuit;
  const winning = currentWinner(plays, lead, trump)!;
  const ours = sameSide(winning.seat, seat) && winning.seat !== seat;
  const last = plays.length === 3;
  const pot = plays.reduce((a, p) => a + worth(p.card), 0);
  const winners = legal.filter((c) => beats(c, winning.card, lead, trump));
  /** A card nobody still to play can beat. */
  const certain = (c: Card): boolean =>
    last || (c.suit === trump ? unseenAbove(trump, c.rank) === 0 : false);
  const partnerSafe =
    last || (winning.card.suit === trump && unseenAbove(trump, winning.card.rank) === 0);

  if (ours) {
    // Partner has it: feed the trick when it is safe, else stay out of the way.
    if (partnerSafe) return richest(legal);
    return cheapest(legal);
  }
  if (winners.length > 0) {
    const sure = winners.filter(certain);
    // Bring a point or a ten home on a trick that cannot be taken back.
    if (sure.length > 0) {
      const bring = richest(sure);
      if (pot + worth(bring) >= 3 || bring.suit !== trump) return last ? bring : cheapest(sure);
    }
    // Not sure of it: contest a trick worth having, with a card that risks nothing.
    const safe = winners.filter((c) => worth(c) < 3);
    if (safe.length > 0 && pot >= 4) return cheapest(safe);
  }
  // Losing the trick: give it as little as possible.
  return cheapest(legal);
}
