// Bridge playing-style personas. Same hands, different dispositions: Dasher
// opens and bids game a shade lighter, Anchor a shade sounder, and the default
// (Standard) is unchanged. Also checks the lead-style dial on the lead engine.

import { describe, expect, it } from 'vitest';
import { dealHand, makeMatch } from '../src/core/engine.js';
import { mulberry32 } from '../src/modules/prng.js';
import { bridge } from '../src/games/bridge.js';
import { makeBridgeBidder } from '../src/bots/bridgeBidder.js';
import { chooseBridgeLead } from '../src/bots/bridgeLead.js';
import { STANDARD_PERSONA, DASHER_PERSONA, ANCHOR_PERSONA } from '../src/bots/bridgePersona.js';
import { BRIDGE_PARTNERSHIPS } from '../src/games/bridge.js';
import type {
  Call, Card, Contract, HandState, Level, SeatedCall, SeatIndex, StandardSuit, Strain,
} from '../src/core/types.js';

function hand(clubs: number[], diamonds: number[], hearts: number[], spades: number[]): Card[] {
  const out: Card[] = [];
  const add = (suit: StandardSuit, ranks: number[]): void => {
    for (const r of ranks) out.push({ suit, rank: r, id: `${suit}-${r}` });
  };
  add('clubs', clubs); add('diamonds', diamonds); add('hearts', hearts); add('spades', spades);
  if (out.length !== 13) throw new Error(`hand has ${out.length} cards, need 13`);
  return out;
}

const bid = (level: Level, strain: Strain): Call => ({ kind: 'bid', level, strain });
const pass = (): Call => ({ kind: 'pass' });

function auctionState(hands: readonly Card[][], toCall: SeatIndex, calls: SeatedCall[], standingBid: { level: Level; strain: Strain; by: SeatIndex } | null): HandState {
  const base = dealHand(bridge, makeMatch(bridge), mulberry32(1));
  return {
    ...base,
    hands: hands as unknown as HandState['hands'],
    phase: { kind: 'auction', toCall, calls, standingBid, doubling: 'none', consecutivePasses: 0 },
  } as HandState;
}

const callWith = (persona: typeof STANDARD_PERSONA, h: Card[], seat: SeatIndex, calls: SeatedCall[] = [], sb: { level: Level; strain: Strain; by: SeatIndex } | null = null): Call => {
  const hands: Card[][] = [[], [], [], []];
  hands[seat] = h;
  return makeBridgeBidder(persona)({ state: auctionState(hands, seat, calls, sb), def: bridge, seat, rng: mulberry32(1) });
};

describe('bridge personas: opening discipline', () => {
  it('Dasher opens an 11-count that Standard and Anchor pass', () => {
    const h = hand([14, 5, 4], [13, 11, 3], [12, 7, 2], [11, 9, 8, 4]); // 11 HCP, 3-3-3-4: no Rule of 20
    expect(callWith(DASHER_PERSONA, h, 0)).toEqual(bid(1, 'clubs')); // five-card majors: 3-3 minors open 1♣
    expect(callWith(STANDARD_PERSONA, h, 0)).toEqual(pass());
    expect(callWith(ANCHOR_PERSONA, h, 0)).toEqual(pass());
  });

  it('Anchor passes a flat 12-count that Standard and Dasher open', () => {
    const h = hand([14, 5, 4], [13, 11, 3], [12, 7, 2], [12, 9, 8, 4]); // 12 HCP, 3-3-3-4
    expect(callWith(STANDARD_PERSONA, h, 0)).toEqual(bid(1, 'clubs'));
    expect(callWith(DASHER_PERSONA, h, 0)).toEqual(bid(1, 'clubs'));
    expect(callWith(ANCHOR_PERSONA, h, 0)).toEqual(pass());
  });

  it('Standard opens a 10-count with Rule-of-20 shape at the one level; Anchor makes it a weak two', () => {
    const h = hand([11], [5, 2], [13, 8, 6, 2], [14, 12, 9, 7, 5, 3]); // 10 HCP, 6-4: 10 + 6 + 4 = 20
    expect(callWith(STANDARD_PERSONA, h, 0)).toEqual(bid(1, 'spades'));
    expect(callWith(ANCHOR_PERSONA, h, 0)).toEqual(bid(2, 'spades'));
  });

  it('opens five-card majors: a four-card major that is the longest suit opens a minor instead', () => {
    const flat = hand([14, 5, 4], [13, 11, 3], [12, 7, 2], [12, 9, 8, 4]); // 3-3-3-4 → 1♣
    expect(callWith(STANDARD_PERSONA, flat, 0)).toEqual(bid(1, 'clubs'));
    const fourFour = hand([14, 5], [13, 11, 3], [12, 7, 6, 2], [12, 9, 8, 4]); // 2-3-4-4 → 1♦
    expect(callWith(STANDARD_PERSONA, fourFour, 0)).toEqual(bid(1, 'diamonds'));
  });
});

describe('bridge personas: game aggression over 1NT', () => {
  const after1NT: SeatedCall[] = [{ seat: 0 as SeatIndex, call: bid(1, 'notrump') }, { seat: 1 as SeatIndex, call: pass() }];
  const sb1NT = { level: 1 as Level, strain: 'notrump' as Strain, by: 0 as SeatIndex };

  it('Dasher bids 3NT on 9 where Standard only invites 2NT', () => {
    const h = hand([14, 9, 5, 2], [13, 8, 4, 2], [12, 6, 3], [7, 3]); // 9 HCP, no four-card major
    expect(callWith(STANDARD_PERSONA, h, 2, after1NT, sb1NT)).toEqual(bid(2, 'notrump'));
    expect(callWith(DASHER_PERSONA, h, 2, after1NT, sb1NT)).toEqual(bid(3, 'notrump'));
  });
});

describe('bridge personas: lead style', () => {
  it('active leads fourth-best from a long suit where passive stays safe', () => {
    // ♠KJ974 is a long honour suit (no sequence). Active attacks it; passive
    // leads a safe short suit instead. Declarer = seat 3, defender seat 0 on lead.
    const h = hand([9, 6, 3, 2], [8, 5], [7, 4], [13, 11, 9, 7, 4]);
    const contract: Contract = { level: 4, strain: 'hearts', doubling: 'none', declarer: 3 as SeatIndex, dummy: 1 as SeatIndex };
    const state = {
      handNumber: 1, dealer: 3 as SeatIndex, hands: [h, [], [], []], wonCards: [[], [], [], []],
      trump: { suit: 'hearts' as StandardSuit, ineligible: null }, breakStatus: {}, completedTricks: [],
      bids: [null, null, null, null], contract, auctionRecord: [],
      phase: { kind: 'playing', trick: { leadSuit: null, plays: [] }, currentPlayer: 0 as SeatIndex, tricksPlayed: 0 },
    } as unknown as HandState;
    const active = chooseBridgeLead(state, 0 as SeatIndex, h, BRIDGE_PARTNERSHIPS, 'active');
    const passive = chooseBridgeLead(state, 0 as SeatIndex, h, BRIDGE_PARTNERSHIPS, 'passive');
    expect(active).toMatchObject({ suit: 'spades', rank: 7 }); // fourth-best of K J 9 [7] 4
    expect(passive.suit).not.toBe('spades'); // stays off the honour suit
  });
});
