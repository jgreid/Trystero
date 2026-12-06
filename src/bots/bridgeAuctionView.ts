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
}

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
  } = {},
): CallMeaning {
  return {
    text,
    alert: opts.alert ?? false,
    ...(opts.hcp ? { hcp: opts.hcp } : {}),
    ...(opts.len ? { minLength: opts.len } : {}),
    ...(opts.max ? { maxLength: opts.max } : {}),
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
