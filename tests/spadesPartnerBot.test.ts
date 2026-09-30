// Partner-aware Tactician (ROADMAP 5): the bidding and play heuristics pinned
// on constructed states, and the guarantee that a game without partnerships
// is untouched.

import { describe, expect, it } from 'vitest';
import { makeTactician, tacticianBid, tacticianBot, trickMaximizeChoose } from '../src/bots/tactician.js';
import { partnershipStatus } from '../src/bots/partnership.js';
import { computeTableMemory } from '../src/modules/memory.js';
import { mulberry32 } from '../src/modules/prng.js';
import { dealHand, makeMatch } from '../src/core/engine.js';
import { bridge, ohHell, spades } from '../src/games/index.js';
import type { Card, CompletedTrick, HandState, Play, SeatIndex } from '../src/core/types.js';
import { card, playingState } from './fixtures.js';

const S = (n: number): SeatIndex => n as SeatIndex;
const rng = mulberry32(1);
const legacy = makeTactician({ partnerAware: false });

/** A Spades playing state for seat 0 (partner 2): `bids`, tricks already won per seat, the open trick. */
function spadesState(opts: {
  hand: readonly Card[];
  bids: readonly [number, number, number, number];
  won?: readonly [number, number, number, number];
  plays?: readonly Play[];
  leadSuit?: Card['suit'] | null;
  spadesBroken?: boolean;
}): HandState {
  const won = opts.won ?? [0, 0, 0, 0];
  const completed: CompletedTrick[] = [];
  won.forEach((n, seat) => {
    for (let i = 0; i < n; i++) {
      completed.push({
        plays: [{ seat: S(seat), card: card('clubs', 2, `-w${seat}-${i}`) }],
        leadSuit: 'clubs',
        trumpSuit: 'spades',
        winner: S(seat),
      });
    }
  });
  const base = playingState({
    hand: opts.hand,
    trumpSuit: 'spades',
    oppHandSizes: [opts.hand.length, opts.hand.length, opts.hand.length, opts.hand.length],
    plays: opts.plays ?? [],
    leadSuit: opts.leadSuit ?? null,
  });
  return {
    ...base,
    bids: [...opts.bids],
    completedTricks: completed,
    breakStatus: { spadesBroken: opts.spadesBroken ?? true },
    phase: { ...base.phase, kind: 'playing', tricksPlayed: completed.length, trick: { leadSuit: opts.leadSuit ?? null, plays: opts.plays ?? [] }, currentPlayer: S(0) },
  };
}

const choose = (state: HandState, def = spades): Card =>
  tacticianBot.chooseCard({ state, def, seat: S(0), rng });

describe('partnershipStatus', () => {
  it('reads both contracts, whether ours is made, and whether the opponents can still be set', () => {
    const s = spadesState({ hand: [card('hearts', 5)], bids: [3, 4, 2, 0], won: [3, 2, 2, 1] });
    const st = partnershipStatus(s, S(0), computeTableMemory(s).tricksWon)!;
    expect(st).toMatchObject({ contractBid: 5, contractTricks: 5, made: true, partnerNilAlive: false, opponentsBid: 4, opponentsTricks: 2, opponentsMade: false, remainingTricks: 1 });
    expect(st.contestOpponents).toBe(false); // they need 2 with 1 trick left: already set
    const alive = spadesState({ hand: [card('hearts', 5), card('hearts', 6)], bids: [3, 4, 0, 1], won: [3, 3, 0, 1] });
    expect(partnershipStatus(alive, S(0), computeTableMemory(alive).tricksWon)).toMatchObject({ partnerNilAlive: true, made: true, contestOpponents: true });
    // A nil bidder's tricks never make the contract.
    const busted = spadesState({ hand: [card('hearts', 5)], bids: [3, 4, 0, 1], won: [2, 3, 1, 1] });
    expect(partnershipStatus(busted, S(0), computeTableMemory(busted).tricksWon)).toMatchObject({ contractTricks: 2, made: false, partnerNilAlive: false });
  });
  it('is null without numeric per-seat bids (an auction game)', () => {
    const b = dealHand(bridge, makeMatch(bridge), mulberry32(3));
    expect(partnershipStatus(b, S(0), [0, 0, 0, 0])).toBeNull();
  });
});

describe('Spades bidding (team-aware)', () => {
  const biddingState = (hand: readonly Card[], partnerBid: number | null): HandState => {
    const s = spadesState({ hand, bids: [0, 0, 0, 0] });
    return { ...s, bids: [null, null, partnerBid, null], phase: { kind: 'bidding', bidder: S(0), bids: [null, null, partnerBid, null], hookForbidden: null } };
  };
  const weak = [card('spades', 2), card('spades', 5), card('hearts', 3), card('hearts', 7), card('clubs', 4), card('clubs', 9), card('diamonds', 6), card('diamonds', 8), card('hearts', 10), card('clubs', 6), card('diamonds', 3), card('hearts', 4), card('clubs', 8)];
  const strong = [card('spades', 14), card('spades', 13), card('spades', 12), card('spades', 4), card('hearts', 14), card('clubs', 14), card('diamonds', 13), card('hearts', 6), card('clubs', 9), card('diamonds', 7), card('hearts', 3), card('clubs', 5), card('diamonds', 2)];
  const bidFor = (hand: readonly Card[], partnerBid: number | null) => tacticianBid({ state: biddingState(hand, partnerBid), def: spades, seat: S(0), rng });

  it('bids nil on a hand with nothing to win, never into a partner who bid nil', () => {
    expect(bidFor(weak, null)).toBe(0);
    expect(bidFor(weak, 3)).toBe(0);
    expect(bidFor(weak, 0)).toBeGreaterThanOrEqual(1);
  });
  it('never bids past what the pair can take, and never zero by accident', () => {
    expect(bidFor(strong, 10)).toBeLessThanOrEqual(3);
    expect(bidFor(strong, 10)).toBeGreaterThanOrEqual(1);
    expect(bidFor(strong, null)).toBeGreaterThanOrEqual(3);
  });
  it('bids one more when covering a partner\'s nil, and a little under the raw count otherwise', () => {
    const raw = tacticianBid({ state: biddingState(strong, null), def: spades, seat: S(0), rng }, { partnerAware: false });
    expect(bidFor(strong, 0)).toBeGreaterThanOrEqual(raw);
    expect(bidFor(strong, null)).toBeLessThanOrEqual(raw);
  });
  it('leaves a game without partnerships exactly as it was', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const s = dealHand(ohHell, makeMatch(ohHell), mulberry32(seed));
      if (s.phase.kind !== 'bidding') continue;
      const seat = s.phase.bidder;
      expect(tacticianBid({ state: s, def: ohHell, seat, rng })).toBe(legacy.chooseBid!({ state: s, def: ohHell, seat, rng }));
    }
  });
});

describe('Spades play (partner-aware)', () => {
  const hand = [card('hearts', 13), card('hearts', 4), card('clubs', 12), card('spades', 9)];

  it('covers partner\'s nil: leads high, wins high before partner, and overtakes a trick partner would win', () => {
    // Leading with partner on a live nil: the highest non-trump.
    const lead = spadesState({ hand, bids: [3, 3, 0, 4] });
    expect(choose(lead).id).toBe(card('hearts', 13).id);
    // Following, partner still to play, we can win: as high as we can.
    const before = spadesState({ hand, bids: [3, 3, 0, 4], plays: [{ seat: S(3), card: card('hearts', 5) }], leadSuit: 'hearts' });
    expect(choose(before).id).toBe(card('hearts', 13).id);
    // Partner already winning with a heart: take it off them with the cheapest winner.
    const rescue = spadesState({
      hand: [card('hearts', 13), card('hearts', 11), card('hearts', 4)],
      bids: [3, 3, 0, 4],
      plays: [{ seat: S(2), card: card('hearts', 10) }, { seat: S(3), card: card('hearts', 5) }],
      leadSuit: 'hearts',
    });
    expect(choose(rescue).id).toBe(card('hearts', 11).id);
    // Without a nil, partner's winning trick is trusted (the old gate).
    const trust = { ...rescue, bids: [3, 3, 2, 4] as HandState['bids'] };
    expect(choose(trust).id).toBe(card('hearts', 4).id);
  });

  it('ducks once the contract is made and the opponents are already made or set; keeps contesting while they can be set', () => {
    const plays = [{ seat: S(3), card: card('hearts', 5) }];
    // Ours made (3+2 with 5), theirs made (4+4 with 8): duck with the highest loser.
    const ducking = spadesState({ hand, bids: [3, 4, 2, 4], won: [3, 4, 2, 4], plays, leadSuit: 'hearts' });
    expect(choose(ducking).id).toBe(card('hearts', 4).id);
    // Ours made, theirs not yet but still possible: contest (win cheaply).
    const contest = spadesState({ hand, bids: [3, 4, 2, 4], won: [3, 2, 2, 2], plays, leadSuit: 'hearts' });
    expect(choose(contest).id).toBe(card('hearts', 13).id);
    // The old Tactician wins regardless.
    expect(legacy.chooseCard({ state: ducking, def: spades, seat: S(0), rng }).id).toBe(card('hearts', 13).id);
  });
});

describe('Bridge play is unchanged (no per-seat bids: the partnership status is null)', () => {
  it('plays the same card as the legacy Tactician at a mid-trick decision of a dealt hand', () => {
    const b = dealHand(bridge, makeMatch(bridge), mulberry32(3));
    const state: HandState = {
      ...b,
      bids: [null, null, null, null],
      trump: { suit: null, ineligible: null },
      completedTricks: [],
      phase: { kind: 'playing', trick: { leadSuit: 'hearts', plays: [{ seat: S(3), card: card('hearts', 6) }] }, currentPlayer: S(0), tricksPlayed: 0 },
    };
    const legal = bridge.legalMoves(state, S(0));
    const mem = computeTableMemory(state);
    expect(trickMaximizeChoose(state, S(0), legal, mem, true, true).id).toBe(trickMaximizeChoose(state, S(0), legal, mem, true, false).id);
  });
});
