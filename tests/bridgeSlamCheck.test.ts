// The slam toolkit and the competitive calls added for the "bidding better,
// more competitive, more diverse" pass: splinters, Jacoby 2NT and its answers,
// the slam check that reads partner's shown range (bridgeBidder.ts slamTry),
// plain Blackwood placement, quantitative 4NT after a 2NT rebid,
// negative doubles, weak jump and 1NT overcalls, and the persona dials
// (Dasher's sacrifices and light preempts, Anchor's sound ones). Each case
// builds its exact sequence and asserts the bidder's call; two run whole
// auctions on fixed hands.

import { describe, expect, it } from 'vitest';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { mulberry32 } from '../src/modules/prng.js';
import { bridge } from '../src/games/bridge.js';
import { bridgeBidder, makeBridgeBidder } from '../src/bots/bridgeBidder.js';
import { ANCHOR_PERSONA, DASHER_PERSONA, STANDARD_PERSONA } from '../src/bots/bridgePersona.js';
import type { Call, Card, HandState, Level, SeatedCall, SeatIndex, StandardSuit, Strain } from '../src/core/types.js';

const SUIT: Record<string, StandardSuit> = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' };
const RANK: Record<string, number> = { A: 14, K: 13, Q: 12, J: 11, T: 10 };
/** "AK9532 K6 QJ A63" → spades, hearts, diamonds, clubs ("-" for a void). */
function h(text: string): Card[] {
  const out: Card[] = [];
  text.split(' ').forEach((part, i) => {
    const suit = SUIT['SHDC'[i]!]!;
    if (part === '-') return;
    for (const ch of part) {
      const rank = RANK[ch] ?? Number(ch);
      out.push({ suit, rank, id: `${suit}-${rank}` });
    }
  });
  if (out.length !== 13) throw new Error(`${text}: ${out.length} cards`);
  return out;
}

const bid = (level: Level, strain: Strain): Call => ({ kind: 'bid', level, strain });
const P: Call = { kind: 'pass' };
const X: Call = { kind: 'double' };
const G: Record<string, Strain> = { C: 'clubs', D: 'diamonds', H: 'hearts', S: 'spades', N: 'notrump' };
/** "1S P 4C P" → calls from `dealer` around the table. */
function seq(text: string, dealer: SeatIndex = 0): SeatedCall[] {
  if (!text) return [];
  return text.split(' ').map((t, i) => ({
    seat: ((dealer + i) % 4) as SeatIndex,
    call: t === 'P' ? P : t === 'X' ? X : bid(Number(t[0]) as Level, G[t.slice(1)]!),
  }));
}

function stateFor(hands: readonly Card[][], calls: readonly SeatedCall[], toCall: SeatIndex, vul = { ns: false, ew: false }): HandState {
  const base = dealHand(bridge, makeMatch(bridge), mulberry32(1));
  let standingBid: { level: Level; strain: Strain; by: SeatIndex } | null = null;
  let doubling: 'none' | 'doubled' | 'redoubled' = 'none';
  for (const c of calls) {
    if (c.call.kind === 'bid') {
      standingBid = { level: c.call.level, strain: c.call.strain, by: c.seat };
      doubling = 'none';
    } else if (c.call.kind === 'double') doubling = 'doubled';
  }
  return {
    ...base,
    hands: hands as unknown as HandState['hands'],
    vulnerability: vul,
    phase: { kind: 'auction', toCall, calls, standingBid, doubling, consecutivePasses: 0 },
  } as HandState;
}

/** The call `seat` makes holding `hand` after `auction` (dealt by seat 0). */
function next(hand: Card[], auction: string, opts: { persona?: typeof STANDARD_PERSONA; vul?: { ns: boolean; ew: boolean } } = {}): Call {
  const calls = seq(auction);
  const seat = (calls.length % 4) as SeatIndex;
  const hands: Card[][] = [[], [], [], []];
  hands[seat] = hand;
  const bidder = opts.persona ? makeBridgeBidder(opts.persona) : bridgeBidder;
  return bidder({ state: stateFor(hands, calls, seat, opts.vul), def: bridge, seat, rng: mulberry32(1) });
}

/** Bid a whole auction with these four hands, dealer seat 0; return it as text. */
function bidOut(hands: Card[][]): string {
  let state = stateFor(hands, [], 0);
  for (let guard = 0; state.phase.kind === 'auction' && guard < 60; guard++) {
    const seat = state.phase.toCall;
    const call = bridgeBidder({ state, def: bridge, seat, rng: mulberry32(1) });
    state = applyMove(bridge, state, { kind: 'call', seat, call });
  }
  const calls = state.phase.kind === 'auction' ? state.phase.calls : (state.auctionRecord ?? []);
  return calls.map(({ call: c }) => (c.kind === 'bid' ? `${c.level}${c.strain[0]!.toUpperCase()}` : c.kind === 'pass' ? 'P' : c.kind === 'double' ? 'X' : 'XX')).join(' ');
}

describe('strong raises of a major', () => {
  it('splinters with four trumps, 10–15 and a singleton (1♠ – 4♣)', () => {
    expect(next(h('Q764 AJ94 AT86 T'), '1S P')).toEqual(bid(4, 'clubs'));
  });
  it('bids Jacoby 2NT with four trumps, 13+ and no shortness', () => {
    expect(next(h('KQ72 AJ5 K84 Q93'), '1S P')).toEqual(bid(2, 'notrump'));
  });
  it('opener answers Jacoby: shortness first, then strength', () => {
    expect(next(h('AQ985 KJ4 KJ32 6'), '1S P 2N P')).toEqual(bid(3, 'clubs')); // singleton club
    expect(next(h('AQ985 K74 Q32 J6'), '1S P 2N P')).toEqual(bid(4, 'spades')); // minimum
    expect(next(h('AQ985 K74 AQ3 J6'), '1S P 2N P')).toEqual(bid(3, 'notrump')); // 15–17
    expect(next(h('AKQ85 K74 AQ3 J6'), '1S P 2N P')).toEqual(bid(3, 'spades')); // 18+
  });
  it('opener asks for aces opposite a splinter with a fitting hand', () => {
    expect(next(h('AK9532 K6 QJ A63'), '1S P 4C P')).toEqual(bid(4, 'notrump'));
  });
  it('opener signs off in game opposite a splinter with wasted values', () => {
    expect(next(h('AJ953 Q6 Q72 KQJ'), '1S P 4C P')).toEqual(bid(4, 'spades'));
  });
});

describe('whole auctions reach the slams', () => {
  it('1♠ – 4♣ (splinter) – 4NT – 5♥ (two aces) – 6♠', () => {
    const auction = bidOut([h('AK9532 K6 QJ A63'), h('8 QT3 K7542 9842'), h('Q764 AJ94 AT86 T'), h('JT 8752 93 KQJ75')]);
    expect(auction).toMatch(/^1S P 4C P 4N P 5H P 6S P P P$/);
  });
  it('a 2NT rebid opposite 15 balanced goes straight to 6NT', () => {
    expect(next(h('KJ4 AJ6 Q32 KJ94'), '1D P 1S P 2N P')).toEqual(bid(6, 'notrump'));
  });
  it('a 2NT rebid opposite 13 balanced invites with a quantitative 4NT', () => {
    expect(next(h('KJ54 A86 Q32 KJ4'), '1D P 1S P 2N P')).toEqual(bid(4, 'notrump'));
  });
});

describe('plain Blackwood (aces, then kings)', () => {
  // 1♠ – 3♠ (limit) – 4NT: the answer counts aces only, whatever the trump honours.
  it('answers 4NT with the ace step: 5♣ 0 or 4, 5♦ 1, 5♥ 2, 5♠ 3', () => {
    expect(next(h('KQ732 K6 KQ54 96'), '1S P 3S P 4N P')).toEqual(bid(5, 'clubs'));
    expect(next(h('KQ732 K6 KQ54 A6'), '1S P 3S P 4N P')).toEqual(bid(5, 'diamonds'));
    expect(next(h('KQ732 A6 KQ54 A6'), '1S P 3S P 4N P')).toEqual(bid(5, 'hearts'));
  });
  it('signs off in five with two aces missing and bids six with one missing', () => {
    expect(next(h('AK985 KQ4 K32 K6'), '1S P 3S P 4N P 5D P')).toEqual(bid(5, 'spades'));
    expect(next(h('AK985 A74 KQ2 K6'), '1S P 3S P 4N P 5D P')).toEqual(bid(6, 'spades'));
  });
  it('answers 5NT with the king step, trump king included', () => {
    expect(next(h('KQ732 K6 KQ54 96'), '1S P 3S P 4N P 5C P 5N P')).toEqual(bid(6, 'spades'));
  });
});

describe('competing', () => {
  it('makes a negative double with an unbid four-card major it cannot show cheaply', () => {
    expect(next(h('82 KJ74 Q93 K852'), '1D 1S')).toEqual(X);
  });
  it('overcalls 1NT on a balanced 16 with their suit stopped', () => {
    expect(next(h('KJ4 AQ6 KJ93 Q84'), '1H')).toEqual(bid(1, 'notrump'));
  });
  it('makes a weak jump overcall on a good six-card suit and 7 HCP', () => {
    expect(next(h('83 KQJ952 74 J63'), '1C')).toEqual(bid(2, 'hearts'));
  });
  it('needs five cards to overcall: a four-card suit passes', () => {
    expect(next(h('AQ84 K72 J63 Q52'), '1C')).toEqual(P);
  });
  it('balances lighter in the pass-out seat', () => {
    expect(next(h('83 KJ952 A74 963'), '1C P P')).toEqual(bid(1, 'hearts'));
  });
});

describe('persona styles', () => {
  // We (N-S) are not vulnerable, they are; partner raised our hearts and they bid game.
  const fav = { ns: false, ew: true };
  it('Dasher sacrifices at favourable vulnerability with a big fit; Standard defends', () => {
    const me = h('3 KQJ8542 T63 82');
    expect(next(me, '1H 1S 2H 4S P P', { persona: DASHER_PERSONA, vul: fav })).toEqual(bid(5, 'hearts'));
    expect(next(me, '1H 1S 2H 4S P P', { persona: STANDARD_PERSONA, vul: fav })).toEqual(P);
  });
  it('Dasher opens three on a six-card suit not vulnerable; Anchor will not preempt a poor suit', () => {
    const six = h('83 QJ9652 K74 63');
    expect(next(six, '', { persona: DASHER_PERSONA })).toEqual(bid(3, 'hearts'));
    expect(next(six, '', { persona: STANDARD_PERSONA })).toEqual(bid(2, 'hearts'));
    expect(next(six, '', { persona: ANCHOR_PERSONA })).toEqual(P);
  });
});
