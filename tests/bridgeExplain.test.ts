// Bridge call explanations (bridgeExplain.ts) and the Forcing 1♣ system
// (bridgeForcingClub.ts). The core check bids thousands of random deals with
// the real bidder, explains every call, and holds each explained HCP range and
// suit length to the hand that made the call — under Standard American, under
// the Forcing 1♣, and with the two systems facing each other. An explanation
// that drifts from what the bots actually bid fails here. Also: the alert
// flags on the artificial calls, and the Forcing 1♣ bidding on fixed hands.

import { describe, expect, it } from 'vitest';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { mulberry32 } from '../src/modules/prng.js';
import { bridge } from '../src/games/bridge.js';
import { bridgeBidder, highCardPoints } from '../src/bots/bridgeBidder.js';
import { describeCall } from '../src/bots/bridgeExplain.js';
import type { BiddingAgreements } from '../src/bots/bridgeSystems.js';
import type { Call, Card, HandState, Level, SeatedCall, SeatIndex, StandardSuit, Strain } from '../src/core/types.js';

const SA: BiddingAgreements = { systems: ['sa', 'sa'] };
const FC: BiddingAgreements = { systems: ['forcingClub', 'forcingClub'] };
const MIXED: BiddingAgreements = { systems: ['forcingClub', 'sa'] };

/** Bid one deal to the end with the Standard-persona bidder; return the calls and the original hands. */
function bidDeal(seed: number, agreements: BiddingAgreements): { calls: readonly SeatedCall[]; hands: readonly (readonly Card[])[] } {
  let state: HandState = dealHand(bridge, makeMatch(bridge), mulberry32(seed));
  const hands = state.hands.map((h) => [...h]);
  for (let guard = 0; state.phase.kind === 'auction' && guard < 100; guard++) {
    const seat = state.phase.toCall;
    const call = bridgeBidder({ state, def: bridge, seat, rng: mulberry32(seed + guard), agreements });
    state = applyMove(bridge, state, { kind: 'call', seat, call });
  }
  const calls = state.phase.kind === 'auction' ? state.phase.calls : (state.auctionRecord ?? []);
  return { calls, hands };
}

const lengthIn = (hand: readonly Card[], s: StandardSuit): number => hand.filter((c) => c.suit === s).length;
const label = (c: Call): string => (c.kind === 'bid' ? `${c.level}${c.strain}` : c.kind);

function violations(agreements: BiddingAgreements, deals: number, seed0: number): string[] {
  const out: string[] = [];
  for (let d = 0; d < deals; d++) {
    const { calls, hands } = bidDeal(seed0 + d, agreements);
    calls.forEach((sc, i) => {
      const meaning = describeCall(calls, i, agreements);
      const hand = hands[sc.seat]!;
      const where = `deal ${seed0 + d}: ${calls.slice(0, i + 1).map((c) => label(c.call)).join(' ')}`;
      if (!meaning.text) out.push(`${where}: no explanation`);
      const hcp = highCardPoints(hand);
      if (meaning.hcp && (hcp < meaning.hcp[0] || hcp > meaning.hcp[1]))
        out.push(`${where}: "${meaning.text}" says ${meaning.hcp.join('–')} HCP, hand has ${hcp}`);
      for (const [suit, min] of Object.entries(meaning.minLength ?? {}))
        if (lengthIn(hand, suit as StandardSuit) < min!)
          out.push(`${where}: "${meaning.text}" promises ${min} ${suit}, hand has ${lengthIn(hand, suit as StandardSuit)}`);
      for (const [suit, max] of Object.entries(meaning.maxLength ?? {}))
        if (lengthIn(hand, suit as StandardSuit) > max!)
          out.push(`${where}: "${meaning.text}" promises at most ${max} ${suit}, hand has ${lengthIn(hand, suit as StandardSuit)}`);
    });
  }
  return out;
}

describe('describeCall agrees with the bots on every call they make', () => {
  it('Standard American, 1500 deals', () => {
    expect(violations(SA, 1500, 1)).toEqual([]);
  });
  it('Forcing 1♣ for both sides, 1500 deals', () => {
    expect(violations(FC, 1500, 10_001)).toEqual([]);
  });
  it('Forcing 1♣ (N-S) against Standard American (E-W), 1500 deals', () => {
    expect(violations(MIXED, 1500, 20_001)).toEqual([]);
  });
});

const bid = (level: Level, strain: Strain): Call => ({ kind: 'bid', level, strain });
const P: Call = { kind: 'pass' };
/** Seat the calls dealer-first from seat 0. */
const seated = (...calls: Call[]): SeatedCall[] => calls.map((call, i) => ({ seat: (i % 4) as SeatIndex, call }));
const last = (calls: SeatedCall[], agreements: BiddingAgreements = SA) => describeCall(calls, calls.length - 1, agreements);

describe('describeCall: alerts on the artificial calls', () => {
  it('alerts Stayman and transfers over 1NT, not the natural 3NT', () => {
    expect(last(seated(bid(1, 'notrump'), P, bid(2, 'clubs'))).alert).toBe(true);
    expect(last(seated(bid(1, 'notrump'), P, bid(2, 'diamonds'))).text).toMatch(/hearts/);
    expect(last(seated(bid(1, 'notrump'), P, bid(2, 'hearts'))).alert).toBe(true);
    expect(last(seated(bid(1, 'notrump'), P, bid(3, 'notrump'))).alert).toBe(false);
  });
  it('alerts the strong 2♣ and its negative 2♦ reply', () => {
    expect(last(seated(bid(2, 'clubs'))).alert).toBe(true);
    expect(last(seated(bid(2, 'clubs'), P, bid(2, 'diamonds'))).alert).toBe(true);
  });
  it('alerts plain Blackwood answers (aces) and the 5NT king answers', () => {
    const c = seated(bid(1, 'spades'), P, bid(3, 'spades'), P, bid(4, 'notrump'), P, bid(5, 'hearts'));
    expect(last(c).alert).toBe(true);
    expect(last(c).text).toMatch(/2 aces/);
    expect(last(seated(bid(1, 'spades'), P, bid(3, 'spades'), P, bid(4, 'notrump'), P, bid(5, 'clubs'))).text).toMatch(/0 or 4 aces/);
    expect(last(seated(bid(1, 'spades'), P, bid(3, 'spades'), P, bid(4, 'notrump'), P, bid(5, 'clubs'), P, bid(5, 'notrump'), P, bid(6, 'diamonds'))).text).toMatch(/1 king/);
  });
  it('reads 4NT as quantitative when partner bid notrump and no suit is agreed', () => {
    const c = seated(bid(1, 'diamonds'), P, bid(1, 'spades'), P, bid(2, 'notrump'), P, bid(4, 'notrump'));
    expect(last(c).text).toMatch(/Quantitative/);
    expect(last(c).alert).toBe(false);
  });
  it('the 1♣ opening is natural in Standard American and alerted in the Forcing 1♣', () => {
    expect(last(seated(bid(1, 'clubs'))).alert).toBe(false);
    expect(last(seated(bid(1, 'clubs')), FC).alert).toBe(true);
    const neg = last(seated(bid(1, 'clubs'), P, bid(1, 'diamonds')), FC);
    expect(neg.alert).toBe(true);
    expect(neg.hcp).toEqual([0, 7]);
  });
  it('explains each side by its own system', () => {
    // N-S play the Forcing 1♣, E-W Standard American: East's 1♣ (seat 1) is natural.
    const c: SeatedCall[] = [{ seat: 0, call: P }, { seat: 1, call: bid(1, 'clubs') }];
    expect(describeCall(c, 1, MIXED).alert).toBe(false);
    expect(describeCall([{ seat: 0, call: bid(1, 'clubs') }], 0, MIXED).alert).toBe(true);
  });
});

/** A 13-card hand from ranks per suit (clubs, diamonds, hearts, spades). */
function hand(clubs: number[], diamonds: number[], hearts: number[], spades: number[]): Card[] {
  const out: Card[] = [];
  const add = (suit: StandardSuit, ranks: number[]) => ranks.forEach((r) => out.push({ suit, rank: r, id: `${suit}-${r}` }));
  add('clubs', clubs);
  add('diamonds', diamonds);
  add('hearts', hearts);
  add('spades', spades);
  if (out.length !== 13) throw new Error(`hand has ${out.length} cards`);
  return out;
}

function callFor(h: Card[], prior: SeatedCall[], agreements: BiddingAgreements = FC): Call {
  const seat = (prior.length % 4) as SeatIndex;
  const base = dealHand(bridge, makeMatch(bridge), mulberry32(1));
  let sb: { level: Level; strain: Strain; by: SeatIndex } | null = null;
  for (const c of prior) if (c.call.kind === 'bid') sb = { level: c.call.level, strain: c.call.strain, by: c.seat };
  const hands = [[], [], [], []] as Card[][];
  hands[seat] = h;
  const state = {
    ...base,
    dealer: 0,
    hands,
    phase: { kind: 'auction', toCall: seat, calls: prior, standingBid: sb, doubling: 'none', consecutivePasses: 0 },
  } as unknown as HandState;
  return bridgeBidder({ state, def: bridge, seat, rng: mulberry32(1), agreements });
}

describe('Forcing 1♣: the bots bid the system', () => {
  it('opens a forcing 1♣ on a balanced 12 (Standard American\'s 1♣ is natural)', () => {
    const h = hand([13, 9, 5], [14, 8, 4], [12, 7, 3], [13, 6, 4, 2]); // 3-3-3-4, 12 HCP
    expect(highCardPoints(h)).toBe(12);
    expect(callFor(h, [])).toEqual(bid(1, 'clubs'));
    expect(callFor(h, [], SA)).toEqual(bid(1, 'clubs'));
    expect(last(seated(bid(1, 'clubs')), FC).alert).toBe(true);
    expect(last(seated(bid(1, 'clubs')), SA).alert).toBe(false);
  });
  it('opens 1NT on 15–17 with stoppers, 1♣ on 15–16 with two suits unstopped', () => {
    const stopped = hand([14, 11, 5], [13, 8, 4], [13, 12, 3], [12, 11, 4, 2]); // 16, all stopped
    expect(highCardPoints(stopped)).toBe(16);
    expect(callFor(stopped, [])).toEqual(bid(1, 'notrump'));
    const holes = hand([14, 13, 12, 5], [14, 13, 2], [9, 7, 3], [8, 6, 4]); // 16, hearts and spades open
    expect(highCardPoints(holes)).toBe(16);
    expect(callFor(holes, [])).toEqual(bid(1, 'clubs'));
  });
  it('opens 1♣ with long clubs, 1♦ with four diamonds only in a 4-4-4-1', () => {
    expect(callFor(hand([14, 13, 9, 7, 5, 3], [14, 4], [13, 8, 2], [6, 3]), [])).toEqual(bid(1, 'clubs'));
    expect(callFor(hand([14, 9, 5, 3], [14, 13, 4, 2], [13, 8, 7, 2], [6]), [])).toEqual(bid(1, 'diamonds'));
    expect(callFor(hand([14, 9, 5, 3], [4], [13, 8, 7, 2], [14, 13, 6, 2]), [])).toEqual(bid(1, 'clubs'));
  });
  it('answers 1♣ with the negative 1♦ on 0–7, whatever the shape', () => {
    const weak = hand([9, 5], [8, 4], [12, 10, 7, 5, 3, 2], [11, 6, 4]); // 3 HCP, six hearts
    expect(callFor(weak, seated(bid(1, 'clubs'), P))).toEqual(bid(1, 'diamonds'));
  });
  it('shows a 4-card major positively with 8+', () => {
    const h = hand([9, 5, 3], [13, 4, 2], [14, 10, 7, 5], [11, 6, 4]); // 8 HCP
    expect(callFor(h, seated(bid(1, 'clubs'), P))).toEqual(bid(1, 'hearts'));
  });
  it('rebids 2NT with 18–19 balanced after the negative', () => {
    const h = hand([14, 13, 5], [14, 12, 4], [13, 9, 3], [12, 11, 4, 2]); // 19
    expect(highCardPoints(h)).toBe(19);
    expect(callFor(h, seated(bid(1, 'clubs'), P, bid(1, 'diamonds'), P))).toEqual(bid(2, 'notrump'));
  });
  it('Standard American seats ignore the other side\'s agreement', () => {
    const h = hand([13, 9, 5], [14, 8, 4], [12, 7, 3], [13, 6, 4, 2]); // 12, balanced
    // Seat 1 (E-W, Standard American under MIXED): a natural 1♣, not the forcing one.
    expect(callFor(h, seated(P), MIXED)).toEqual(bid(1, 'clubs'));
    expect(last(seated(P, bid(1, 'clubs')), MIXED).alert).toBe(false);
  });
});
