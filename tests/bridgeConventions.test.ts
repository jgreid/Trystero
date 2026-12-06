// Bridge bidder conventions: weak-two openings, Stayman (both seats), and the
// Blackwood ace-response. Each is driven by constructing the exact auction the
// convention keys on and asserting the bidder's call.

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

/** Build a 13-card hand from explicit ranks per suit (clubs, diamonds, hearts, spades). */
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
const seatedBid = (seat: SeatIndex, level: Level, strain: Strain): SeatedCall =>
  ({ seat, call: bid(level, strain) });
const seatedPass = (seat: SeatIndex): SeatedCall => ({ seat, call: { kind: 'pass' } });

interface AuctionOpts {
  readonly hands: readonly Card[][];
  readonly seat: SeatIndex;
  readonly toCall: SeatIndex;
  readonly calls?: readonly SeatedCall[];
  readonly standingBid?: { level: Level; strain: Strain; by: SeatIndex } | null;
}

/** A bridge auction-phase HandState with the given hands and call history. */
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
      doubling: 'none',
      consecutivePasses: 0,
    },
  } as HandState;
}

const call = (opts: AuctionOpts): Call =>
  bridgeBidder({ state: auctionState(opts), def: bridge, seat: opts.seat, rng: mulberry32(1) });

describe('bridgeBidder weak-two openings', () => {
  it('opens 2♥ on a good six-card heart suit with sub-opening values', () => {
    // ♥ A Q 9 7 5 3 (6 HCP, six cards); nothing else of note → weak two.
    const h = hand([8, 4], [10, 6], [14, 12, 9, 7, 5, 3], [9, 5, 2]);
    expect(highCardPoints(h)).toBe(6);
    const c = call({ hands: [h, [], [], []], seat: 0, toCall: 0 });
    expect(c).toEqual(bid(2, 'hearts'));
  });

  it('prefers a one-level opening over a weak two on opening values', () => {
    // 13 HCP with a five-card spade suit → 1♠, not a weak two.
    const h = hand([11, 9, 2], [13, 6], [12, 8, 4], [14, 13, 7, 5, 3]);
    expect(highCardPoints(h)).toBe(13);
    const c = call({ hands: [h, [], [], []], seat: 0, toCall: 0 });
    expect(c).toEqual(bid(1, 'spades'));
  });

  it('does not open a weak two in clubs (reserved) — passes instead', () => {
    // Six clubs, 7 HCP: not a weak-two suit, no other 6-carder → pass.
    const h = hand([14, 12, 9, 7, 5, 3], [10, 6], [8, 4], [9, 5, 2]);
    expect(highCardPoints(h)).toBe(6);
    const c = call({ hands: [h, [], [], []], seat: 0, toCall: 0 });
    expect(c).toEqual({ kind: 'pass' });
  });

  it('still opens 1NT on a balanced 15–17', () => {
    const h = hand([14, 9, 6], [13, 8, 5], [13, 7, 4], [14, 12, 5, 2]);
    expect(highCardPoints(h)).toBe(16);
    const c = call({ hands: [h, [], [], []], seat: 0, toCall: 0 });
    expect(c).toEqual(bid(1, 'notrump'));
  });
});

describe('bridgeBidder Stayman', () => {
  // Partner (seat 0) opened 1NT; seat 2 (partner of 0) responds.
  const after1NT: SeatedCall[] = [seatedBid(0, 1, 'notrump'), seatedPass(1)];
  const sb1NT = { level: 1 as Level, strain: 'notrump' as Strain, by: 0 as SeatIndex };

  it('responder bids 2♣ with game interest and a four-card major', () => {
    // ♠ A 9 5 2 (four spades), 9 HCP → Stayman.
    const h = hand([10, 6, 3, 2], [13, 8, 4], [12, 7], [14, 9, 5, 2]);
    expect(highCardPoints(h)).toBe(9);
    const c = call({ hands: [[], [], h, []], seat: 2, toCall: 2, calls: after1NT, standingBid: sb1NT });
    expect(c).toEqual(bid(2, 'clubs'));
  });

  it('does not use Stayman without a four-card major — invites in notrump instead', () => {
    // 9 HCP, 3-3-3-4, no four-card major: no Stayman, but 9 opposite a 15–17
    // 1NT is ~24–26 combined, so the invitational 2NT (not a pass) is correct.
    const h = hand([14, 9, 5, 2], [13, 8, 4], [12, 7, 3], [10, 6, 2]);
    const c = call({ hands: [[], [], h, []], seat: 2, toCall: 2, calls: after1NT, standingBid: sb1NT });
    expect(c).toEqual(bid(2, 'notrump'));
  });

  it('opener rebids 2♥ over 2♣ holding four hearts', () => {
    // Seat 0 opened 1NT, seat 2 answered 2♣; opener shows hearts.
    const calls: SeatedCall[] = [...after1NT, seatedBid(2, 2, 'clubs'), seatedPass(3)];
    const sb = { level: 2 as Level, strain: 'clubs' as Strain, by: 2 as SeatIndex };
    const h = hand([14, 9, 5], [13, 7, 2], [14, 8, 5, 3], [12, 6, 4]); // four hearts
    const c = call({ hands: [h, [], [], []], seat: 0, toCall: 0, calls, standingBid: sb });
    expect(c).toEqual(bid(2, 'hearts'));
  });

  it('opener rebids 2♦ over 2♣ with no four-card major', () => {
    const calls: SeatedCall[] = [...after1NT, seatedBid(2, 2, 'clubs'), seatedPass(3)];
    const sb = { level: 2 as Level, strain: 'clubs' as Strain, by: 2 as SeatIndex };
    const h = hand([14, 9, 5, 2], [13, 7, 2], [12, 8, 4], [14, 6, 3]); // no 4-card major
    const c = call({ hands: [h, [], [], []], seat: 0, toCall: 0, calls, standingBid: sb });
    expect(c).toEqual(bid(2, 'diamonds'));
  });

  it('responder raises to game over a matching major with 10+ HCP', () => {
    // Seat 2 bid 2♣, opener (seat 0) rebid 2♥; responder has four hearts + 10 HCP.
    const calls: SeatedCall[] = [
      ...after1NT,
      seatedBid(2, 2, 'clubs'),
      seatedPass(3),
      seatedBid(0, 2, 'hearts'),
      seatedPass(1),
    ];
    const sb = { level: 2 as Level, strain: 'hearts' as Strain, by: 0 as SeatIndex };
    const h = hand([10, 6, 3], [13, 8, 4], [14, 12, 9, 5], [13, 7, 2]); // 4 hearts, 12 HCP
    expect(highCardPoints(h)).toBeGreaterThanOrEqual(10);
    const c = call({ hands: [[], [], h, []], seat: 2, toCall: 2, calls, standingBid: sb });
    expect(c).toEqual(bid(4, 'hearts'));
  });
});

describe('bridgeBidder Blackwood ace-response', () => {
  // Spades agreed (1♠ – 3♠); partner (seat 0) bid 4NT; seat 2 answers with
  // the ace step (plain Blackwood: the trump king and queen do not count).
  const sb4NT = { level: 4 as Level, strain: 'notrump' as Strain, by: 0 as SeatIndex };
  const calls4NT: SeatedCall[] = [
    seatedBid(0, 1, 'spades'), seatedPass(1), seatedBid(2, 3, 'spades'), seatedPass(3),
    seatedBid(0, 4, 'notrump'), seatedPass(1),
  ];

  const aceStep: [number, Strain][] = [
    [0, 'clubs'],
    [1, 'diamonds'],
    [2, 'hearts'],
    [3, 'spades'],
  ];
  for (const [aces, strain] of aceStep) {
    it(`responds 5${strain[0]?.toUpperCase()} showing ${aces} ace(s)`, () => {
      // Build a hand with exactly `aces` aces (rank 14) and otherwise low cards.
      const clubs = [aces > 0 ? 14 : 9, 8, 7, 6];
      const diamonds = [aces > 1 ? 14 : 5, 4, 3];
      const hearts = [aces > 2 ? 14 : 8, 6, 2];
      const spades = [13, 12, 5];
      const h = hand(clubs, diamonds, hearts, spades);
      expect(h.filter((c) => c.rank === 14).length).toBe(aces);
      const c = call({ hands: [[], [], h, []], seat: 2, toCall: 2, calls: calls4NT, standingBid: sb4NT });
      expect(c).toEqual(bid(5, strain));
    });
  }

  it('treats four aces as the 5♣ step (0-or-4)', () => {
    const h = hand([14, 8, 7], [14, 5, 4], [14, 6, 2], [14, 9, 5, 3]);
    expect(h.filter((c) => c.rank === 14).length).toBe(4);
    const c = call({ hands: [[], [], h, []], seat: 2, toCall: 2, calls: calls4NT, standingBid: sb4NT });
    expect(c).toEqual(bid(5, 'clubs'));
  });
});
