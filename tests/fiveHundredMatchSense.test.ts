// Five Hundred bid by the match score (bots/fiveHundredBidder.ts `matchSwing`):
// a side goes out only by making a bid that takes it to the target, and is out
// at minus the target, so near either end a bid is worth more or less than its
// points. Covers the swing itself, the deal's stamp of the match scores, and
// the bidder's two changes of mind: the bid that goes out, and the bid that
// stops the other side going out.

import { describe, expect, it } from 'vitest';
import type { Call, HandState, SeatIndex } from '../src/core/types.js';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { fiveHundred } from '../src/games/index.js';
import { mulberry32 } from '../src/modules/prng.js';
import { MATCH_WORTH, bidWorth, fiveHundredCall, matchSwing } from '../src/bots/fiveHundredBidder.js';

const call = (state: HandState, seat: SeatIndex): Call => fiveHundredCall({ state, def: fiveHundred, seat, rng: mulberry32(1) });
const withScores = (state: HandState, scores: readonly number[]): HandState =>
  ({ ...state, standing: { scores, target: 500 } }) as unknown as HandState;

describe('Five Hundred: the match in the bid', () => {
  it('a bid is worth its points until it can end the match', () => {
    expect(matchSwing(0.6, 120, null)).toBe(0);
    expect(matchSwing(0.6, 120, { score: 200, target: 500 })).toBe(0);
    expect(matchSwing(0.6, 120, { score: 380, target: 500 })).toBeCloseTo(0.6 * MATCH_WORTH);
    expect(matchSwing(0.6, 120, { score: -380, target: 500 })).toBeCloseTo(-0.4 * MATCH_WORTH);
    expect(bidWorth(7, 'hearts', 7, 1.2, { score: 300, target: 500 })).toBeGreaterThan(bidWorth(7, 'hearts', 7, 1.2));
  });

  it('every deal carries the match scores and the target', () => {
    const match = { ...makeMatch(fiveHundred, { targetScore: 500 }), cumulativeScores: [120, -40, 120, -40] as const };
    const state = dealHand(fiveHundred, match as ReturnType<typeof makeMatch>, mulberry32(5));
    expect(state.standing).toEqual({ scores: [120, -40, 120, -40], target: 500 });
  });

  it('a side that any bid would take out opens hands it would pass at love all, and never passes one it would bid', () => {
    let opened = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const state = dealHand(fiveHundred, makeMatch(fiveHundred, { targetScore: 500 }), mulberry32(seed));
      if (state.phase.kind !== 'auction') continue;
      const seat = state.phase.toCall;
      const level = call(withScores(state, [0, 0, 0, 0]), seat);
      const out = [0, 0, 0, 0].map((_, s) => (s % 2 === seat % 2 ? 460 : 0));
      const near = call(withScores(state, out), seat);
      // (It may bid lower than it would have: six is enough to go out, and safer.)
      if (level.kind === 'bid') expect(near.kind).toBe('bid');
      else if (near.kind === 'bid') opened++;
    }
    expect(opened).toBeGreaterThan(5);
  });

  it('a side passes less readily over the bid that would take the other side out', () => {
    let fought = 0;
    let gaveWay = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const dealt = dealHand(fiveHundred, makeMatch(fiveHundred, { targetScore: 500 }), mulberry32(seed));
      if (dealt.phase.kind !== 'auction') continue;
      const opener = dealt.phase.toCall;
      const state = applyMove(fiveHundred, dealt, { kind: 'call', seat: opener, call: { kind: 'bid', level: 7, strain: 'hearts' } });
      if (state.phase.kind !== 'auction') continue;
      const seat = state.phase.toCall;
      const level = call(withScores(state, [0, 0, 0, 0]), seat);
      const theirs = [0, 0, 0, 0].map((_, s) => (s % 2 === opener % 2 ? 400 : 0));
      const near = call(withScores(state, theirs), seat);
      if (level.kind === 'pass' && near.kind === 'bid') fought++;
      if (level.kind === 'bid' && near.kind === 'pass') gaveWay++;
    }
    expect(fought).toBeGreaterThan(3);
    expect(gaveWay).toBe(0);
  });
});
