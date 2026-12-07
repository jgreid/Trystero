// Bridge card play that reads the auction and the play (src/bots/bridgeInference.ts):
// the constraints each seat's calls put on its hand, the violation score PIMC
// uses to keep layouts that fit the bidding, the guarantee that the real deal
// always fits the bots' own auction (ranges and re-bidding), the re-bid check
// cutting mismatched layouts, restricted choice, and defenders' signals.

import { describe, expect, it } from 'vitest';
import '../src/bots/allBotKits.js';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import type { HandState, SeatIndex } from '../src/core/types.js';
import { bridge } from '../src/games/bridge.js';
import { bridgeBidder } from '../src/bots/bridgeBidder.js';
import { mulberry32 } from '../src/modules/prng.js';
import type { Card, Contract } from '../src/core/types.js';
import { auctionConstraints, drawLayout, drawRebidLayout, layoutViolation, playedBySeat, playLikelihood, rebidMismatches, signalsHigh } from '../src/bots/bridgeInference.js';

const ALL: SeatIndex[] = [0, 1, 2, 3];

/** Deal `seed` and let the bots bid it out; returns the state at the opening lead (or null if passed out). */
function bidOut(seed: number): HandState | null {
  let state: HandState = dealHand(bridge, makeMatch(bridge), mulberry32(seed));
  const rng = mulberry32(seed * 7);
  while (state.phase.kind === 'auction') {
    const seat = state.phase.toCall;
    state = applyMove(bridge, state, { kind: 'call', seat, call: bridgeBidder({ state, def: bridge, seat, rng }) });
  }
  return state.phase.kind === 'playing' ? state : null;
}

const hcpOf = (state: HandState, seat: SeatIndex): number =>
  state.hands[seat].reduce((a, c) => a + (c.rank === 14 ? 4 : c.rank === 13 ? 3 : c.rank === 12 ? 2 : c.rank === 11 ? 1 : 0), 0);

describe('auction constraints', () => {
  it('the real deal fits the bots’ own auction on every board', () => {
    let boards = 0;
    for (let seed = 1; seed <= 150; seed++) {
      const state = bidOut(seed);
      if (!state) continue;
      boards++;
      const c = auctionConstraints(state, ALL, undefined, bridge.partnerships!);
      expect(layoutViolation(state, playedBySeat(state), c), `seed ${seed}`).toBe(0);
    }
    expect(boards).toBeGreaterThan(100);
  });

  it('reads a 1NT opening as 15–17 and scores a layout outside it', () => {
    // Find a board the bots open 1NT on.
    for (let seed = 1; seed <= 300; seed++) {
      const state = bidOut(seed);
      const first = state?.auctionRecord?.find((x) => x.call.kind === 'bid');
      if (!state || !first || first.call.kind !== 'bid' || first.call.level !== 1 || first.call.strain !== 'notrump') continue;
      const opener = first.seat;
      const [c] = auctionConstraints(state, [opener], undefined, bridge.partnerships!);
      expect(c?.hcp).toEqual([15, 17]);
      // Swap opener's hand with a seat that holds fewer points: the layout no longer fits.
      const weak = ALL.find((s) => s !== opener && hcpOf(state, s) < 15)!;
      const hands = [...state.hands] as HandState['hands'][number][];
      [hands[opener], hands[weak]] = [hands[weak]!, hands[opener]!];
      const swapped = { ...state, hands: hands as unknown as HandState['hands'] };
      expect(layoutViolation(swapped, playedBySeat(state), [c!])).toBeGreaterThan(0);
      return;
    }
    throw new Error('no 1NT opening in 300 deals');
  });
});

describe('drawLayout', () => {
  it('imagines the opening leader’s unseen hands to fit the bidding', () => {
    let checked = 0;
    for (let seed = 1; seed <= 60 && checked < 20; seed++) {
      const state = bidOut(seed);
      if (!state || state.phase.kind !== 'playing') continue;
      const leader = state.phase.currentPlayer;
      const hidden = ALL.filter((s) => s !== leader);
      const c = auctionConstraints(state, hidden, undefined, bridge.partnerships!);
      if (c.length === 0) continue;
      const rng = mulberry32(seed);
      for (let i = 0; i < 5; i++) {
        const world = drawLayout(bridge, state, leader, rng, c, playedBySeat(state), 4, hidden, 300);
        expect(world).not.toBeNull();
        expect(world!.hands[leader]).toEqual(state.hands[leader]); // own hand untouched
        expect(layoutViolation(world!, playedBySeat(state), c), `seed ${seed}`).toBe(0);
      }
      checked++;
    }
    expect(checked).toBeGreaterThan(10);
  });

  it('with one draw it is the auction-blind sampler', () => {
    const state = bidOut(3)!;
    const leader = state.phase.kind === 'playing' ? state.phase.currentPlayer : 0;
    const world = drawLayout(bridge, state, leader, mulberry32(1), [], [], 40);
    expect(world).not.toBeNull();
  });
});

describe('re-bidding a layout', () => {
  it('the real deal is bid the same way by the bots on every board', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const state = bidOut(seed);
      if (!state) continue;
      expect(rebidMismatches(bridge, state, state, playedBySeat(state), ALL, bridgeBidder, undefined, mulberry32(1)), `seed ${seed}`).toBe(0);
    }
  });

  it('layouts kept by the re-bid check match the auction more often than ranges alone', () => {
    let rangeMiss = 0;
    let rebidMiss = 0;
    for (let seed = 1; seed <= 25; seed++) {
      const state = bidOut(seed);
      if (!state || state.phase.kind !== 'playing') continue;
      const leader = state.phase.currentPlayer;
      const hidden = ALL.filter((s) => s !== leader);
      const c = auctionConstraints(state, hidden, undefined, bridge.partnerships!);
      const played = playedBySeat(state);
      const rng = mulberry32(seed);
      for (let i = 0; i < 3; i++) {
        const a = drawLayout(bridge, state, leader, rng, c, played, 4, hidden, 300)!;
        const b = drawRebidLayout(bridge, state, leader, rng, c, played, hidden, { draws: 4, repairs: 300, attempts: 30, bidder: bridgeBidder })!;
        rangeMiss += rebidMismatches(bridge, state, a, played, hidden, bridgeBidder, undefined, rng);
        rebidMiss += rebidMismatches(bridge, state, b, played, hidden, bridgeBidder, undefined, rng);
      }
    }
    expect(rebidMiss).toBeLessThan(rangeMiss / 2);
  });
});

// A hand-built position: South (0) declares 1NT, West (1) leads. Only the
// fields playLikelihood reads are filled in.
const card = (suit: Card['suit'], rank: number): Card => ({ suit, rank, id: `${suit}-${rank}` });
const contract: Contract = { level: 1, strain: 'notrump', doubling: 'none', declarer: 0, dummy: 2 };
function position(tricks: { seat: SeatIndex; card: Card }[][], hands: Card[][]): { state: HandState; world: HandState } {
  const completed = tricks.map((plays) => ({ plays, leadSuit: plays[0]!.card.suit, trumpSuit: null, winner: plays[0]!.seat }));
  const base = {
    contract,
    trump: { suit: null },
    completedTricks: completed,
    phase: { kind: 'playing', trick: { plays: [] }, currentPlayer: 0, tricksPlayed: completed.length },
  } as unknown as HandState;
  return { state: base, world: { ...base, hands: hands as unknown as HandState['hands'] } };
}

describe('restricted choice', () => {
  it('a defender who played the queen held the jack half as often', () => {
    // East (3) plays the ♠Q under South's ♠A. Layout A: East held QJ; layout B: Q alone.
    const trick = [[{ seat: 0 as SeatIndex, card: card('spades', 14) }, { seat: 1 as SeatIndex, card: card('spades', 2) }, { seat: 2 as SeatIndex, card: card('spades', 3) }, { seat: 3 as SeatIndex, card: card('spades', 12) }]];
    const played = [[card('spades', 14)], [card('spades', 2)], [card('spades', 3)], [card('spades', 12)]];
    const a = position(trick, [[], [card('spades', 4)], [], [card('spades', 11)]]);
    const b = position(trick, [[], [card('spades', 11)], [], [card('spades', 4)]]);
    const la = playLikelihood(a.state, a.world, played, [3]);
    const lb = playLikelihood(b.state, b.world, played, [3]);
    expect(la / lb).toBeCloseTo(0.5);
  });
});

describe('defenders\' signals', () => {
  it('attitude on partner\'s lead: high with the ace, king or queen', () => {
    expect(signalsHigh([card('hearts', 13), card('hearts', 7), card('hearts', 3)], 1, 3, [0, 2])).toBe(true);
    expect(signalsHigh([card('hearts', 9), card('hearts', 7), card('hearts', 3)], 1, 3, [0, 2])).toBe(false);
  });
  it('count on declarer\'s lead: high with an even number', () => {
    expect(signalsHigh([card('clubs', 8), card('clubs', 3)], 0, 1, [0, 2])).toBe(true);
    expect(signalsHigh([card('clubs', 8), card('clubs', 5), card('clubs', 3)], 0, 1, [0, 2])).toBe(false);
  });
  it('a layout where partner\'s card was not their signal is less likely', () => {
    // West (1) leads ♥2; dummy plays the ♥9; East (3) follows with the ♥8 (high: encouraging).
    const trick = [[{ seat: 1 as SeatIndex, card: card('hearts', 2) }, { seat: 2 as SeatIndex, card: card('hearts', 9) }, { seat: 3 as SeatIndex, card: card('hearts', 8) }, { seat: 0 as SeatIndex, card: card('hearts', 10) }]];
    const played = [[card('hearts', 10)], [card('hearts', 2)], [card('hearts', 9)], [card('hearts', 8)]];
    const withHonour = position(trick, [[], [], [], [card('hearts', 13), card('hearts', 3)]]); // K83: high = right
    const without = position(trick, [[], [], [], [card('hearts', 6), card('hearts', 3)]]); // 863: should have played the 3
    expect(playLikelihood(withHonour.state, withHonour.world, played, [3])).toBe(1);
    expect(playLikelihood(without.state, without.world, played, [3])).toBeLessThan(1);
  });
});
