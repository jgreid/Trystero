// Slam machinery and the rest of the standard toolkit: strong 2♣, Jacoby
// transfers, quantitative 4NT, Blackwood placement, weak preempts, and takeout
// doubles. Each is driven by constructing its exact sequence and asserting the
// bidder's call.

import { describe, expect, it } from 'vitest';
import { dealHand, makeMatch } from '../src/core/engine.js';
import { mulberry32 } from '../src/modules/prng.js';
import { bridge } from '../src/games/bridge.js';
import { bridgeBidder, highCardPoints } from '../src/bots/bridgeBidder.js';
import type {
  Call,
  Card,
  HandState,
  Level,
  SeatedCall,
  SeatIndex,
  StandardSuit,
  Strain,
} from '../src/core/types.js';

function hand(clubs: number[], diamonds: number[], hearts: number[], spades: number[]): Card[] {
  const out: Card[] = [];
  const add = (suit: StandardSuit, ranks: number[]): void => {
    for (const r of ranks) out.push({ suit, rank: r, id: `${suit}-${r}` });
  };
  add('clubs', clubs);
  add('diamonds', diamonds);
  add('hearts', hearts);
  add('spades', spades);
  if (out.length !== 13) throw new Error(`hand has ${out.length} cards, need 13`);
  return out;
}

const bid = (level: Level, strain: Strain): Call => ({ kind: 'bid', level, strain });
const pass = (): Call => ({ kind: 'pass' });
const dbl = (): Call => ({ kind: 'double' });
const sBid = (seat: SeatIndex, level: Level, strain: Strain): SeatedCall => ({ seat, call: bid(level, strain) });
const sPass = (seat: SeatIndex): SeatedCall => ({ seat, call: pass() });
const sDbl = (seat: SeatIndex): SeatedCall => ({ seat, call: dbl() });

interface AuctionOpts {
  readonly hands: readonly Card[][];
  readonly seat: SeatIndex;
  readonly toCall: SeatIndex;
  readonly calls?: readonly SeatedCall[];
  readonly standingBid?: { level: Level; strain: Strain; by: SeatIndex } | null;
  readonly doubling?: 'none' | 'doubled' | 'redoubled';
}

function auctionState(opts: AuctionOpts): HandState {
  const base = dealHand(bridge, makeMatch(bridge), mulberry32(1));
  return {
    ...base,
    hands: opts.hands as unknown as HandState['hands'],
    phase: {
      kind: 'auction',
      toCall: opts.toCall,
      calls: opts.calls ?? [],
      standingBid: opts.standingBid ?? null,
      doubling: opts.doubling ?? 'none',
      consecutivePasses: 0,
    },
  } as HandState;
}

const call = (opts: AuctionOpts): Call =>
  bridgeBidder({ state: auctionState(opts), def: bridge, seat: opts.seat, rng: mulberry32(1) });

const only = (h: Card[], seat: SeatIndex): Card[][] => {
  const hands: Card[][] = [[], [], [], []];
  hands[seat] = h;
  return hands;
};

describe('strong 2♣', () => {
  it('opens 2♣ on 22+ HCP', () => {
    const h = hand([5, 4, 3, 2], [14, 13, 6], [14, 13, 11], [14, 13, 12]); // ♦AK ♥AKJ ♠AKQ = 24
    expect(highCardPoints(h)).toBe(24);
    expect(call({ hands: only(h, 0), seat: 0, toCall: 0 })).toEqual(bid(2, 'clubs'));
  });

  it('responder makes the game-forcing 2♦ waiting bid', () => {
    const h = hand([9, 7, 5, 2], [10, 8, 4], [9, 6, 3], [10, 7, 3]); // a bust — still 2♦, GF
    const calls = [sBid(0, 2, 'clubs'), sPass(1)];
    const c = call({ hands: only(h, 2), seat: 2, toCall: 2, calls, standingBid: { level: 2, strain: 'clubs', by: 0 } });
    expect(c).toEqual(bid(2, 'diamonds'));
  });

  it('opener rebids 2NT over 2♦ on a balanced 22–24', () => {
    const h = hand([14, 3, 2], [13, 12, 4], [14, 12, 7], [14, 13, 12, 5]); // ♣A ♦KQ ♥AQ ♠AKQ = 24, 4-3-3-3
    expect(highCardPoints(h)).toBe(24);
    const calls = [sBid(0, 2, 'clubs'), sPass(1), sBid(2, 2, 'diamonds'), sPass(3)];
    const c = call({ hands: only(h, 0), seat: 0, toCall: 0, calls, standingBid: { level: 2, strain: 'diamonds', by: 2 } });
    expect(c).toEqual(bid(2, 'notrump'));
  });
});

describe('Jacoby transfers over 1NT', () => {
  const after1NT = [sBid(0, 1, 'notrump'), sPass(1)];
  const sb1NT = { level: 1 as Level, strain: 'notrump' as Strain, by: 0 as SeatIndex };

  it('responder transfers with a five-card major (2♦ shows hearts)', () => {
    const h = hand([8, 5, 4], [14, 6, 2], [13, 12, 7, 5, 3], [9, 4]); // 5 hearts, ♥KQ ♦A = 9
    expect(highCardPoints(h)).toBe(9);
    const c = call({ hands: only(h, 2), seat: 2, toCall: 2, calls: after1NT, standingBid: sb1NT });
    expect(c).toEqual(bid(2, 'diamonds'));
  });

  it('opener completes the transfer (2♦ → 2♥)', () => {
    const h = hand([14, 9, 6], [13, 8, 5], [13, 7, 4], [14, 12, 5, 2]); // any 1NT hand
    const calls = [...after1NT, sBid(2, 2, 'diamonds'), sPass(3)];
    const c = call({ hands: only(h, 0), seat: 0, toCall: 0, calls, standingBid: { level: 2, strain: 'diamonds', by: 2 } });
    expect(c).toEqual(bid(2, 'hearts'));
  });

  it('responder bids game after the transfer with a six-card major and 10+', () => {
    const h = hand([9, 5], [13, 6], [14, 13, 7, 5, 3, 2], [12, 8, 4]); // 6 hearts, ♥AK ♦K ♠Q = 12
    expect(highCardPoints(h)).toBe(12);
    const calls = [...after1NT, sBid(2, 2, 'diamonds'), sPass(3), sBid(0, 2, 'hearts'), sPass(1)];
    const c = call({ hands: only(h, 2), seat: 2, toCall: 2, calls, standingBid: { level: 2, strain: 'hearts', by: 0 } });
    expect(c).toEqual(bid(4, 'hearts'));
  });
});

describe('quantitative 4NT over 1NT', () => {
  const after1NT = [sBid(0, 1, 'notrump'), sPass(1)];
  const sb1NT = { level: 1 as Level, strain: 'notrump' as Strain, by: 0 as SeatIndex };

  it('responder invites slam with a balanced 16 and no four-card major', () => {
    const h = hand([14, 12, 8, 4], [14, 12, 7, 5], [13, 6, 2], [11, 3]); // ♣AQ ♦AQ ♥K ♠J = 16, no 4-card major
    expect(highCardPoints(h)).toBe(16);
    const c = call({ hands: only(h, 2), seat: 2, toCall: 2, calls: after1NT, standingBid: sb1NT });
    expect(c).toEqual(bid(4, 'notrump'));
  });

  it('opener accepts the invitation with a maximum (17 → 6NT)', () => {
    const h = hand([14, 9, 6], [14, 8, 5], [14, 7, 4], [14, 12, 5, 2]); // four aces + ♠Q = 18? verify
    // ♣A ♦A ♥A ♠AQ = 4+4+4+6 = 18 — a clear maximum.
    const calls = [...after1NT, sBid(2, 4, 'notrump'), sPass(3)];
    const c = call({ hands: only(h, 0), seat: 0, toCall: 0, calls, standingBid: { level: 4, strain: 'notrump', by: 2 } });
    expect(c).toEqual(bid(6, 'notrump'));
  });

  it('opener declines the invitation with a minimum (15 → pass)', () => {
    const h = hand([13, 9, 6], [13, 8, 5], [13, 7, 4], [14, 12, 5, 2]); // ♣K ♦K ♥K ♠AQ = 15
    expect(highCardPoints(h)).toBe(15);
    const calls = [...after1NT, sBid(2, 4, 'notrump'), sPass(3)];
    const c = call({ hands: only(h, 0), seat: 0, toCall: 0, calls, standingBid: { level: 4, strain: 'notrump', by: 2 } });
    expect(c).toEqual(pass());
  });
});

describe('Blackwood placement', () => {
  it('signs off in the small slam with one ace missing', () => {
    // 1♥ – 4NT (Blackwood, hearts implied) – 5♥ (two aces); I hold one → total 3 → 6♥.
    const h = hand([12, 8, 5], [13, 6, 4], [13, 9, 5, 2], [14, 7, 3]); // ♥K four, ♠A one ace, 12 HCP
    expect(h.filter((c) => c.rank === 14).length).toBe(1);
    const calls = [sBid(0, 1, 'hearts'), sPass(1), sBid(2, 4, 'notrump'), sPass(3), sBid(0, 5, 'hearts'), sPass(1)];
    const c = call({ hands: only(h, 2), seat: 2, toCall: 2, calls, standingBid: { level: 5, strain: 'hearts', by: 0 } });
    expect(c).toEqual(bid(6, 'hearts'));
  });

  it('signs off at the five level with two aces missing', () => {
    // 1♠ – 4NT – 5♣ (0 or 4; I have 2, so partner has 0) → total 2 → sign off 5♠.
    const h = hand([12, 8, 5], [14, 6, 4], [13, 9, 5], [14, 12, 9, 3]); // ♦A + ♠A = two aces, 4 spades
    expect(h.filter((c) => c.rank === 14).length).toBe(2);
    const calls = [sBid(0, 1, 'spades'), sPass(1), sBid(2, 4, 'notrump'), sPass(3), sBid(0, 5, 'clubs'), sPass(1)];
    const c = call({ hands: only(h, 2), seat: 2, toCall: 2, calls, standingBid: { level: 5, strain: 'clubs', by: 0 } });
    expect(c).toEqual(bid(5, 'spades'));
  });
});

describe('preemptive openings', () => {
  it('opens 3 of a suit on a weak seven-card suit', () => {
    const h = hand([14, 11, 9, 7, 5, 3, 2], [8, 4], [9, 6], [10, 5]); // 7 clubs, ♣A ♣J = 5 HCP
    expect(highCardPoints(h)).toBe(5);
    expect(call({ hands: only(h, 0), seat: 0, toCall: 0 })).toEqual(bid(3, 'clubs'));
  });
});

describe('takeout doubles', () => {
  it('doubles a one-level opening with opening values and takeout shape', () => {
    // RHO opened 1♥; I am short in hearts with support for the other three suits.
    const h = hand([13, 11, 8, 3], [14, 12, 7, 5], [6, 2], [13, 8, 4]); // ♣KJ ♦AQ ♠K = 13, 2 hearts
    expect(highCardPoints(h)).toBe(13);
    const c = call({ hands: only(h, 2), seat: 2, toCall: 2, calls: [sBid(1, 1, 'hearts')], standingBid: { level: 1, strain: 'hearts', by: 1 } });
    expect(c).toEqual(dbl());
  });

  it('advancer answers a takeout double (never passes it)', () => {
    // (1♥) X (P) to me: I bid my longest unbid suit — spades.
    const h = hand([8, 5, 3], [10, 6, 2], [9, 4], [13, 9, 7, 4, 2]); // 5 spades, ♠K = 3 HCP
    const calls = [sBid(1, 1, 'hearts'), sDbl(2), sPass(3)];
    const c = call({ hands: only(h, 0), seat: 0, toCall: 0, calls, standingBid: { level: 1, strain: 'hearts', by: 1 }, doubling: 'doubled' });
    expect(c).toEqual(bid(1, 'spades'));
  });
});

describe('Jacoby transfer then 4NT is Key Card Blackwood, not quantitative', () => {
  it('opener answers the key-card step after 1NT – 2♦ (transfer) – 2♥ – 4NT', () => {
    // Opener (seat 0) opened 1NT with two aces and the heart king and completed
    // a heart transfer; partner's 4NT asks for key cards with hearts agreed, so
    // answer 5♦ = 0 or 3 key cards (♣A, ♦A, ♥K) — NOT a quantitative 6NT/pass.
    const opener = hand([14, 13, 6], [14, 8, 5], [13, 7, 4], [11, 10, 3, 2]); // ♣AK ♦A ♥K ♠J = 15, 2 aces
    expect(opener.filter((c) => c.rank === 14).length).toBe(2);
    const calls: SeatedCall[] = [
      sBid(0, 1, 'notrump'), sPass(1),
      sBid(2, 2, 'diamonds'), sPass(3),
      sBid(0, 2, 'hearts'), sPass(1),
      sBid(2, 4, 'notrump'), sPass(3),
    ];
    const c = call({ hands: only(opener, 0), seat: 0, toCall: 0, calls, standingBid: { level: 4, strain: 'notrump', by: 2 } });
    expect(c).toEqual(bid(5, 'diamonds'));
  });
});

describe('Blackwood placement stays in the agreed trump (never PASS into the response strain)', () => {
  it('minor-suit sign-off after an ace response that outranks 5-of-trump', () => {
    // Clubs agreed (1♣–3♣); I ask 4NT; partner shows 2 aces with 5♥. I hold 0
    // aces (total 2, two missing) → sign off. 5♣ is below the artificial 5♥, so
    // a bare bid(5,♣) degraded to PASS and stranded the contract in 5♥; the
    // sign-off must instead stay in clubs (stepping up to 6♣).
    const myHand = hand([13, 12, 11, 10, 9, 8], [13, 12], [13, 12], [13, 12, 2]); // 0 aces
    expect(myHand.filter((c) => c.rank === 14).length).toBe(0);
    const calls: SeatedCall[] = [
      sBid(0, 1, 'clubs'), sPass(1), sBid(2, 3, 'clubs'), sPass(3),
      sBid(0, 4, 'notrump'), sPass(1), sBid(2, 5, 'hearts'), sPass(3),
    ];
    const c = call({ hands: only(myHand, 0), seat: 0, toCall: 0, calls, standingBid: { level: 5, strain: 'hearts', by: 2 } });
    expect(c.kind).toBe('bid');
    if (c.kind === 'bid') {
      expect(c.strain).toBe('clubs');
      expect(c.level).toBeGreaterThanOrEqual(6);
    }
  });

  it('5NT king-ask small-slam placement above a king response lands in trump or 6NT, not PASS', () => {
    // Clubs agreed; after Key Card + 5NT king-ask, partner shows one king
    // outside trumps with 6♦. With too few kings I place the small slam — 6♣
    // is below 6♦, so rather than PASS into 6♦ the placement is 6NT.
    const myHand = hand([14, 12, 11, 10, 9, 8, 7], [14, 12], [14, 3], [12, 2]); // 3 aces, 0 kings
    const calls: SeatedCall[] = [
      sBid(0, 1, 'clubs'), sPass(1), sBid(2, 3, 'clubs'), sPass(3),
      sBid(0, 4, 'notrump'), sPass(1), sBid(2, 5, 'spades'), sPass(3),
      sBid(0, 5, 'notrump'), sPass(1), sBid(2, 6, 'diamonds'), sPass(3),
    ];
    const c = call({ hands: only(myHand, 0), seat: 0, toCall: 0, calls, standingBid: { level: 6, strain: 'diamonds', by: 2 } });
    expect(c.kind).toBe('bid');
    if (c.kind === 'bid') {
      // Either 6-of-trump if it were legal (it isn't, below 6♦) or 6NT — never PASS.
      expect(c.level).toBe(6);
      expect(['clubs', 'notrump']).toContain(c.strain);
    }
  });
});
