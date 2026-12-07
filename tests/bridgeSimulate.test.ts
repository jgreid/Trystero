// Bidding by simulation (src/bots/bridgeSimulate.ts) and the Strategist's
// simulating bidder: candidates scored in IMPs on deals that fit the auction,
// double dummy; the review stays off for the plain bidder and without DDS.

import { beforeAll, describe, expect, it } from 'vitest';
import '../src/bots/allBotKits.js';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import type { HandState, SeatIndex } from '../src/core/types.js';
import { bridge } from '../src/games/bridge.js';
import { bridgeBidder, makeBridgeBidder } from '../src/bots/bridgeBidder.js';
import { simulateContracts } from '../src/bots/bridgeSimulate.js';
import { loadDdsSolver } from '../src/modules/ddsSolver.js';
import { mulberry32 } from '../src/modules/prng.js';

beforeAll(async () => {
  expect(await loadDdsSolver()).toBe(true);
});

/** Bid deal `seed` until `calls` calls have been made (still in the auction), or null. */
function auctionAfter(seed: number, calls: number): HandState | null {
  let state: HandState = dealHand(bridge, makeMatch(bridge), mulberry32(seed));
  const rng = mulberry32(seed);
  for (let i = 0; i < calls && state.phase.kind === 'auction'; i++) {
    const seat = state.phase.toCall;
    state = applyMove(bridge, state, { kind: 'call', seat, call: bridgeBidder({ state, def: bridge, seat, rng }) });
  }
  return state.phase.kind === 'auction' ? state : null;
}

describe('simulateContracts', () => {
  it('scores a grand slam on ordinary values far below game', () => {
    let checked = 0;
    for (let seed = 1; seed <= 30 && checked < 4; seed++) {
      const state = auctionAfter(seed, 3);
      if (!state || state.phase.kind !== 'auction') continue;
      const seat = state.phase.toCall;
      const opts = { samples: 6, plainBidder: bridgeBidder, partnerships: bridge.partnerships! };
      const imps = simulateContracts(bridge, state, seat, mulberry32(seed), [
        { level: 3, strain: 'notrump', declarer: seat, call: { kind: 'pass' } },
        { level: 7, strain: 'notrump', declarer: seat, call: { kind: 'pass' } },
      ], opts);
      expect(imps).not.toBeNull();
      expect(imps![0]).toBe(0);
      expect(imps![1]).toBeLessThan(0);
      checked++;
    }
    expect(checked).toBe(4);
  });

  it('is deterministic for a fixed random stream', () => {
    const state = auctionAfter(5, 2)!;
    const seat = (state.phase as { toCall: SeatIndex }).toCall;
    const run = (): number[] | null => simulateContracts(bridge, state, seat, mulberry32(9), [
      { level: 3, strain: 'notrump', declarer: seat, call: { kind: 'pass' } },
      { level: 4, strain: 'spades', declarer: seat, call: { kind: 'pass' } },
    ], { samples: 4, plainBidder: bridgeBidder, partnerships: bridge.partnerships! });
    expect(run()).toEqual(run());
  });
});

describe('the simulating bidder', () => {
  it('always returns a legal call and agrees with the plain bidder outside final placements', () => {
    const strong = makeBridgeBidder(undefined, { simulate: true, samples: 4 });
    let differ = 0;
    let calls = 0;
    for (let seed = 1; seed <= 12; seed++) {
      let state: HandState = dealHand(bridge, makeMatch(bridge), mulberry32(seed));
      const rng = mulberry32(seed * 3);
      while (state.phase.kind === 'auction') {
        const seat = state.phase.toCall;
        const a = strong({ state, def: bridge, seat, rng });
        const b = bridgeBidder({ state, def: bridge, seat, rng: mulberry32(1) });
        calls++;
        if (JSON.stringify(a) !== JSON.stringify(b)) {
          differ++;
          // A changed call is a placement: pass, or a bid at game level or higher.
          expect(a.kind === 'pass' || (a.kind === 'bid' && a.level >= 3)).toBe(true);
        }
        state = applyMove(bridge, state, { kind: 'call', seat, call: a }); // throws if illegal
      }
    }
    expect(differ).toBeLessThan(calls / 4);
  });
});
