// The Bridge auction as one seat sees it, and the shape of a call's meaning.
// Shared by the explanations (bridgeExplain.ts), the Forcing 1♣
// (bridgeForcingClub.ts) and the bidder's system dispatch (bridgeBidder.ts).
// Built from the calls alone: public information only.

import type { Call, Partnerships, SeatedCall, SeatIndex, StandardSuit, Strain } from '../core/types.js';
import { CROSS_TABLE, teamOf } from '../core/types.js';

export type BidCall = Extract<Call, { kind: 'bid' }>;

export interface CallMeaning {
  /** One line a player reads: "Stayman: asks for a 4-card major …". */
  readonly text: string;
  /** Artificial: the call does not promise the strain it names. */
  readonly alert: boolean;
  /** HCP the call shows, inclusive. Absent when the call shows no particular strength. */
  readonly hcp?: readonly [number, number];
  /** Cards the call promises, per suit. */
  readonly minLength?: Partial<Record<StandardSuit, number>>;
  /** At most this many cards, per suit (a splinter's singleton or void). */
  readonly maxLength?: Partial<Record<StandardSuit, number>>;
  /**
   * What the call asks of partner: 'round' = partner may not pass it (when the
   * next hand passes); 'game' = neither partner passes below game from here;
   * 'no' = passable even though a game force is on. Absent: not forcing. The
   * bidder obeys this (bridgeBidder.ts `partnerForces`), so a bot never passes
   * a call its own explanation calls forcing.
   */
  readonly forcing?: Forcing;
}

export type Forcing = 'round' | 'game' | 'no';

/** The top of an open-ended HCP range ("22+"). */
export const MAX_HCP = 37;

const GLYPH: Record<Strain, string> = { clubs: '♣', diamonds: '♦', hearts: '♥', spades: '♠', notrump: 'NT' };
export const bidText = (b: { level: number; strain: Strain }): string => `${b.level}${GLYPH[b.strain]}`;
export const isBid = (c: Call): c is BidCall => c.kind === 'bid';
export const same = (b: BidCall | null | undefined, level: number, strain: Strain): boolean =>
  !!b && b.level === level && b.strain === strain;

/** A meaning with optional bounds, spelled compactly at the call sites. */
export function m(
  text: string,
  opts: {
    alert?: boolean;
    hcp?: readonly [number, number];
    len?: Partial<Record<StandardSuit, number>>;
    max?: Partial<Record<StandardSuit, number>>;
    forcing?: Forcing;
  } = {},
): CallMeaning {
  return {
    text,
    alert: opts.alert ?? false,
    ...(opts.hcp ? { hcp: opts.hcp } : {}),
    ...(opts.len ? { minLength: opts.len } : {}),
    ...(opts.max ? { maxLength: opts.max } : {}),
    ...(opts.forcing ? { forcing: opts.forcing } : {}),
  };
}

/** Every fact the bidder branches on, from the caller's seat, just before their call. */
export interface AuctionView {
  readonly seat: SeatIndex;
  readonly partner: SeatIndex;
  readonly side: 0 | 1;
  readonly prior: readonly SeatedCall[];
  readonly myBids: readonly BidCall[];
  readonly partnerBids: readonly BidCall[];
  readonly myLastBid: BidCall | null;
  readonly iHaveBid: boolean;
  readonly iHaveActed: boolean;
  /** The standing bid before this call, or null. */
  readonly sb: (BidCall & { by: SeatIndex }) | null;
  /** Our side's first bid and who made it. */
  readonly opening: BidCall | null;
  readonly openerSeat: SeatIndex | null;
  /** The auction's very first bid was ours. */
  readonly weOpened: boolean;
  /** No opponent has bid or doubled yet. */
  readonly uncontested: boolean;
}

/** The cheapest level at which `strain` can be bid over the standing bid `sb`. */
export function cheapestLevel(sb: { level: number; strain: Strain } | null, strain: Strain): number {
  if (!sb) return 1;
  return STRAIN_ORDER.indexOf(strain) > STRAIN_ORDER.indexOf(sb.strain) ? sb.level : sb.level + 1;
}
const STRAIN_ORDER: readonly Strain[] = ['clubs', 'diamonds', 'hearts', 'spades', 'notrump'];

/** Was the bid at `index` a jump: above the cheapest level its strain could be bid at then? */
export function jumpedAt(calls: readonly SeatedCall[], index: number): boolean {
  const c = calls[index]?.call;
  if (!c || !isBid(c)) return false;
  let sb: BidCall | null = null;
  for (let i = 0; i < index; i++) { const x = calls[i]!.call; if (isBid(x)) sb = x; }
  return c.level > cheapestLevel(sb, c.strain);
}

/**
 * `bidder`'s first bid came directly over an opponent's bid (a free bid, not a
 * reply inside the partnership's own system): scanning back from it, an
 * opponent's bid is met before either partner's call.
 */
export function firstBidOverInterference(calls: readonly SeatedCall[], bidder: SeatIndex, partnerships: Partnerships = CROSS_TABLE): boolean {
  const side = teamOf(partnerships, bidder);
  const i = calls.findIndex((c) => c.seat === bidder && isBid(c.call));
  for (let k = i - 1; k >= 0; k--) {
    const c = calls[k]!;
    if (teamOf(partnerships, c.seat) === side) return false;
    if (isBid(c.call)) return true;
  }
  return false;
}

/**
 * An opponent bid after `bidder`'s side began bidding and before `bidder`'s
 * own first bid: that bid was not made in the partnership's uncontested system.
 */
export function contestedBeforeFirstBid(calls: readonly SeatedCall[], bidder: SeatIndex, partnerships: Partnerships = CROSS_TABLE): boolean {
  const side = teamOf(partnerships, bidder);
  const from = calls.findIndex((c) => teamOf(partnerships, c.seat) === side && isBid(c.call));
  const to = calls.findIndex((c) => c.seat === bidder && isBid(c.call));
  if (from < 0) return false;
  return calls.slice(from + 1, to < 0 ? calls.length : to).some((c) => teamOf(partnerships, c.seat) !== side && isBid(c.call));
}

/** A notrump stopper in a suit: A, Kx, Qxx or Jxxx. */
export function stopperIn(hand: readonly { suit: string; rank: number }[], suit: StandardSuit): boolean {
  const cards = hand.filter((c) => c.suit === suit).map((c) => c.rank);
  return cards.includes(14) || (cards.includes(13) && cards.length >= 2) || (cards.includes(12) && cards.length >= 3) || (cards.includes(11) && cards.length >= 4);
}

export function auctionView(
  prior: readonly SeatedCall[],
  seat: SeatIndex,
  partnerships: Partnerships = CROSS_TABLE,
): AuctionView {
  const side = teamOf(partnerships, seat);
  const pair = partnerships[side];
  const partner: SeatIndex = pair[0] === seat ? pair[1] : pair[0];
  const bidsOf = (s: SeatIndex): BidCall[] =>
    prior.filter((c) => c.seat === s && isBid(c.call)).map((c) => c.call as BidCall);
  const myBids = bidsOf(seat);
  const partnerBids = bidsOf(partner);
  let sb: (BidCall & { by: SeatIndex }) | null = null;
  for (const c of prior) if (isBid(c.call)) sb = { ...c.call, by: c.seat };
  const ours = prior.filter((c) => teamOf(partnerships, c.seat) === side && isBid(c.call));
  const first = prior.find((c) => isBid(c.call));
  return {
    seat,
    partner,
    side,
    prior,
    myBids,
    partnerBids,
    myLastBid: myBids.at(-1) ?? null,
    iHaveBid: myBids.length > 0,
    iHaveActed: prior.some((c) => c.seat === seat && c.call.kind !== 'pass'),
    sb,
    opening: (ours[0]?.call as BidCall | undefined) ?? null,
    openerSeat: ours[0]?.seat ?? null,
    weOpened: first ? teamOf(partnerships, first.seat) === side : false,
    uncontested: !prior.some((c) => teamOf(partnerships, c.seat) !== side && c.call.kind !== 'pass'),
  };
}
