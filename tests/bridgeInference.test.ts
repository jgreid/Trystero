// Bridge card play that reads the auction (src/bots/bridgeInference.ts): the
// constraints each seat's calls put on its hand, the violation score PIMC
// uses to keep layouts that fit the bidding, and the guarantee that the real
// deal always fits the bots' own auction (so the filter never steers PIMC away
// from the truth when bots bid).

import { describe, expect, it } from 'vitest';
import '../src/bots/allBotKits.js';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import type { HandState, SeatIndex } from '../src/core/types.js';
import { bridge } from '../src/games/bridge.js';
import { bridgeBidder } from '../src/bots/bridgeBidder.js';
import { mulberry32 } from '../src/modules/prng.js';
import { auctionConstraints, drawLayout, layoutViolation, playedBySeat } from '../src/bots/bridgeInference.js';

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
