// The strong 2♣ auction (bridgeBidder.ts strongTwoClubs and its explanations
// in bridgeExplain.ts). 2♦ is the NEGATIVE reply, 0–7 HCP; 8+ bids a
// five-card major, a long minor or 2NT. Covers: responder's first call on
// fixed hands, the slow raise (4–7) against the jump to game (a bust), the one
// stop below game (2♣ – 2♦ – 2NT passed on 0–2), the explanation a player
// sees on each of those calls, and a property over 1,500 dealt strong-2♣
// auctions per system: every explained HCP range and suit length holds for
// the hand that made the call, and no uncontested auction ends below game
// except that 2NT stop.

import { describe, expect, it } from 'vitest';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { mulberry32 } from '../src/modules/prng.js';
import { bridge } from '../src/games/bridge.js';
import { bridgeBidder, highCardPoints } from '../src/bots/bridgeBidder.js';
import { describeCall } from '../src/bots/bridgeExplain.js';
import type { BiddingAgreements } from '../src/bots/bridgeSystems.js';
import type { Call, Card, HandState, Level, SeatedCall, SeatIndex, StandardSuit, Strain } from '../src/core/types.js';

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
const PASS: Call = { kind: 'pass' };

/** South (seat 0) opens 2♣; `ours` are the partnership's later calls in turn (N, S, N, …), the opponents pass. */
function auction(...ours: Call[]): SeatedCall[] {
  const calls: SeatedCall[] = [{ seat: 0, call: bid(2, 'clubs') }, { seat: 1, call: PASS }];
  ours.forEach((call, i) => {
    const seat = (i % 2 === 0 ? 2 : 0) as SeatIndex;
    calls.push({ seat, call }, { seat: ((seat + 1) % 4) as SeatIndex, call: PASS });
  });
  return calls;
}

/** The bidder's call for `seat` holding `h` after `calls`. */
function callOf(seat: SeatIndex, h: Card[], calls: SeatedCall[]): Call {
  const base = dealHand(bridge, makeMatch(bridge), mulberry32(1));
  const hands: Card[][] = [[], [], [], []];
  hands[seat] = h;
  const lastBid = [...calls].reverse().find((c) => c.call.kind === 'bid')!;
  const sb = lastBid.call as Extract<Call, { kind: 'bid' }>;
  const state = {
    ...base,
    hands: hands as unknown as HandState['hands'],
    phase: {
      kind: 'auction',
      toCall: seat,
      calls,
      standingBid: { level: sb.level, strain: sb.strain, by: lastBid.seat },
      doubling: 'none',
      consecutivePasses: 1,
    },
  } as HandState;
  return bridgeBidder({ state, def: bridge, seat, rng: mulberry32(1) });
}

/** The explanation of `call` made by `seat` after `calls`. */
const explain = (seat: SeatIndex, calls: SeatedCall[], call: Call) =>
  describeCall([...calls, { seat, call }], calls.length);

describe('responding to the strong 2♣', () => {
  it('answers 2♦ on 0–7 HCP, whatever the shape, and says so', () => {
    const bust = hand([9, 7, 5, 2], [10, 8, 4], [9, 6, 3], [10, 7, 3]);
    const seven = hand([13, 8, 5], [12, 9, 4], [11, 7, 6, 5, 3], [11, 2]); // ♣K ♦Q ♥J ♠J = 7, five hearts
    expect(highCardPoints(seven)).toBe(7);
    for (const h of [bust, seven]) expect(callOf(2, h, auction())).toEqual(bid(2, 'diamonds'));
    const meaning = explain(2, auction(), bid(2, 'diamonds'));
    expect(meaning.alert).toBe(true);
    expect(meaning.hcp).toEqual([0, 7]);
    expect(meaning.text).toMatch(/Negative: 0–7 HCP/);
  });

  it('shows a five-card major with 8+', () => {
    const h = hand([8, 5, 4], [14, 6, 2], [13, 12, 7, 5, 3], [9, 4]); // ♥KQ ♦A = 9, five hearts
    expect(callOf(2, h, auction())).toEqual(bid(2, 'hearts'));
    expect(explain(2, auction(), bid(2, 'hearts'))).toMatchObject({ hcp: [8, 37], minLength: { hearts: 5 }, alert: false });
  });

  it('shows a six-card minor at the three level with 8+', () => {
    const h = hand([14, 12, 9, 7, 5, 3], [13, 6], [8, 4, 2], [9, 4]); // ♣AQ ♦K = 9, six clubs
    expect(callOf(2, h, auction())).toEqual(bid(3, 'clubs'));
  });

  it('bids 2NT with 8+ and no suit to show', () => {
    const h = hand([13, 8, 5], [12, 9, 4], [11, 7, 6, 5], [14, 3, 2]); // 4-3-3-3, 10 HCP
    expect(highCardPoints(h)).toBe(10);
    expect(callOf(2, h, auction())).toEqual(bid(2, 'notrump'));
    expect(explain(2, auction(), bid(2, 'notrump'))).toMatchObject({ hcp: [8, 37], maxLength: { hearts: 4, spades: 4 } });
  });

  it('a hand that passed before partner opened still answers (the pass is not its reply)', () => {
    const h = hand([13, 8, 5], [12, 9, 4], [11, 7, 6, 5], [14, 3, 2]);
    const calls: SeatedCall[] = [{ seat: 2, call: PASS }, { seat: 3, call: PASS }, { seat: 0, call: bid(2, 'clubs') }, { seat: 1, call: PASS }];
    expect(callOf(2, h, calls)).toEqual(bid(2, 'notrump'));
  });
});

describe('after the 2♦ negative', () => {
  // Jeff's auction, 2026-12-09: 2♣ – 2♦ – 3♣ – 4♣, explained as "7+ HCP" by a
  // hand that had just shown a waiting bid of any strength.
  const overThreeClubs = auction(bid(2, 'diamonds'), bid(3, 'clubs'));

  it('raises opener\'s suit one level with 4–7 and support; the explanation says 4–7 and forcing', () => {
    const h = hand([12, 8, 5], [13, 9, 4, 2], [7, 6, 5], [10, 3, 2]); // ♣Q ♦K = 5, three clubs
    expect(highCardPoints(h)).toBe(5);
    expect(callOf(2, h, overThreeClubs)).toEqual(bid(4, 'clubs'));
    const meaning = explain(2, overThreeClubs, bid(4, 'clubs'));
    expect(meaning.hcp).toEqual([4, 7]);
    expect(meaning.text).toMatch(/4–7 HCP/);
    expect(meaning.text).toMatch(/Forcing/);
  });

  it('the opener never passes that raise, and a pass there is explained as stopping short', () => {
    const opener = hand([14, 13, 12, 11, 9, 4], [14, 3], [14, 13, 2], [13, 5]); // 6 clubs, 25 HCP
    const calls = auction(bid(2, 'diamonds'), bid(3, 'clubs'), bid(4, 'clubs'));
    const c = callOf(0, opener, calls);
    expect(c.kind).toBe('bid');
    expect(explain(0, calls, PASS).text).toMatch(/forces to game/);
  });

  it('jumps to game with support and a bust', () => {
    const h = hand([9, 7, 5, 2], [10, 8, 4], [9, 6, 3], [10, 7, 3]); // 0 HCP, three spades
    const calls = auction(bid(2, 'diamonds'), bid(2, 'spades'));
    expect(callOf(2, h, calls)).toEqual(bid(4, 'spades'));
    expect(explain(2, calls, bid(4, 'spades')).hcp).toEqual([0, 3]);
  });

  it('shows a five-card suit of its own with no fit, else 3NT', () => {
    const calls = auction(bid(2, 'diamonds'), bid(2, 'hearts'));
    const spades = hand([9, 7, 5], [10, 8, 4], [9, 6], [13, 10, 7, 4, 3]); // five spades, two hearts
    expect(callOf(2, spades, calls)).toEqual(bid(2, 'spades'));
    const flat = hand([13, 7, 5, 2], [10, 8, 4, 3], [9, 6], [11, 7, 3]); // 4 HCP, no five-card suit
    expect(callOf(2, flat, calls)).toEqual(bid(3, 'notrump'));
  });

  it('passes opener\'s 2NT (22–24) only on 0–2 HCP', () => {
    const calls = auction(bid(2, 'diamonds'), bid(2, 'notrump'));
    const two = hand([9, 7, 5, 2], [12, 8, 4], [9, 6, 3], [10, 7, 3]); // ♦Q = 2
    const three = hand([9, 7, 5, 2], [13, 8, 4], [9, 6, 3], [10, 7, 3]); // ♦K = 3
    expect(callOf(2, two, calls)).toEqual(PASS);
    expect(callOf(2, three, calls)).toEqual(bid(3, 'notrump'));
    expect(explain(2, calls, PASS).hcp).toEqual([0, 2]);
  });
});

describe('after a positive reply', () => {
  it('opener raises a positive major with three-card support', () => {
    const opener = hand([14, 13, 4], [14, 13, 12, 5], [13, 7, 2], [14, 12, 3]); // 25, three hearts
    expect(highCardPoints(opener)).toBe(25);
    const calls = auction(bid(2, 'hearts'));
    expect(callOf(0, opener, calls)).toEqual(bid(3, 'hearts'));
    expect(explain(0, calls, bid(3, 'hearts'))).toMatchObject({ minLength: { hearts: 3 } });
  });

  it('opener bids 2NT with a balanced 22–24 and no fit, 3NT with 25+', () => {
    const calls = auction(bid(2, 'spades'));
    const h22 = hand([14, 13, 4, 2], [14, 13, 5], [14, 11, 7, 2], [13, 3]); // 22, two spades
    expect(highCardPoints(h22)).toBe(22);
    expect(callOf(0, h22, calls)).toEqual(bid(2, 'notrump'));
    const h25 = hand([14, 13, 12, 2], [14, 13, 5], [14, 12, 7, 2], [13, 3]); // 25
    expect(highCardPoints(h25)).toBe(25);
    expect(callOf(0, h25, calls)).toEqual(bid(3, 'notrump'));
  });
});

// ── Dealt strong-2♣ auctions ───────────────────────────────────────────────

const lengthIn = (h: readonly Card[], s: StandardSuit): number => h.filter((c) => c.suit === s).length;
const label = (c: Call): string => (c.kind === 'bid' ? `${c.level}${c.strain}` : c.kind);
const gameIn = (s: Strain): number => (s === 'notrump' ? 3 : s === 'hearts' || s === 'spades' ? 4 : 5);

/** Problems found over the first `count` deals from `seed0` on which the first bid is a 2♣ opening. */
function strongDeals(agreements: BiddingAgreements, count: number, seed0: number): { problems: string[]; auctions: number } {
  const problems: string[] = [];
  let auctions = 0;
  for (let seed = seed0; auctions < count; seed++) {
    let state: HandState = dealHand(bridge, makeMatch(bridge), mulberry32(seed));
    const hands = state.hands.map((h) => [...h]);
    if (!hands.some((h) => highCardPoints(h) >= 22)) continue;
    for (let guard = 0; state.phase.kind === 'auction' && guard < 100; guard++) {
      const seat = state.phase.toCall;
      const call = bridgeBidder({ state, def: bridge, seat, rng: mulberry32(seed + guard), agreements });
      state = applyMove(bridge, state, { kind: 'call', seat, call });
    }
    const calls = state.phase.kind === 'auction' ? state.phase.calls : (state.auctionRecord ?? []);
    const first = calls.find((c) => c.call.kind === 'bid');
    if (!first || first.call.kind !== 'bid' || first.call.level !== 2 || first.call.strain !== 'clubs') continue;
    auctions++;
    const where = `deal ${seed}: ${calls.map((c) => label(c.call)).join(' ')}`;
    calls.forEach((sc, i) => {
      const meaning = describeCall(calls, i, agreements);
      const h = hands[sc.seat]!;
      const hcp = highCardPoints(h);
      if (!meaning.text) problems.push(`${where}: call ${i} has no explanation`);
      if (meaning.hcp && (hcp < meaning.hcp[0] || hcp > meaning.hcp[1]))
        problems.push(`${where}: "${meaning.text}" says ${meaning.hcp.join('–')} HCP, hand has ${hcp}`);
      for (const [suit, min] of Object.entries(meaning.minLength ?? {}))
        if (lengthIn(h, suit as StandardSuit) < min) problems.push(`${where}: "${meaning.text}" promises ${min} ${suit}`);
      for (const [suit, max] of Object.entries(meaning.maxLength ?? {}))
        if (lengthIn(h, suit as StandardSuit) > max) problems.push(`${where}: "${meaning.text}" promises at most ${max} ${suit}`);
    });
    // Forcing to game: an uncontested auction stops below game only at 2♣ – 2♦ – 2NT.
    const side = first.seat % 2;
    const contested = calls.some((c) => c.seat % 2 !== side && c.call.kind !== 'pass');
    const ours = calls.filter((c) => c.seat % 2 === side && c.call.kind === 'bid').map((c) => c.call as Extract<Call, { kind: 'bid' }>);
    const last = ours.at(-1)!;
    const bustStop = ours.length === 3 && label(ours[1]!) === '2diamonds' && label(ours[2]!) === '2notrump';
    if (!contested && last.level < gameIn(last.strain) && !bustStop) problems.push(`${where}: stopped below game`);
  }
  return { problems, auctions };
}

describe('dealt strong-2♣ auctions', () => {
  it('Standard American: 1,500 auctions, every explanation true of the hand, none stops below game', () => {
    expect(strongDeals({ systems: ['sa', 'sa'] }, 1500, 1).problems).toEqual([]);
  });
  it('Forcing 1♣ (its 2♣ is the same opening): 1,500 auctions', () => {
    expect(strongDeals({ systems: ['forcingClub', 'forcingClub'] }, 1500, 50_001).problems).toEqual([]);
  });
});
