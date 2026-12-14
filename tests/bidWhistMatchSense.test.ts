// Bid Whist bid by the match score (bots/bidWhistBot.ts, `BidWhistParams`
// goOut / block / ruin). Only the side that plays the bid scores, so a side
// goes out by making a bid and in no other way. Covers, over dealt hands: a
// side that a bid would take out, or whose opponents any bid would take out,
// bids hands it would pass with the scores level, and never the reverse; a
// side that a failed bid would put out passes hands it would bid.

import { describe, expect, it } from 'vitest';
import type { Call, HandState, SeatIndex } from '../src/core/types.js';
import { dealHand, makeMatch } from '../src/core/engine.js';
import { bidWhist } from '../src/games/index.js';
import { mulberry32 } from '../src/modules/prng.js';
import { bidWhistCall } from '../src/bots/bidWhistBot.js';

const target = bidWhist.defaultTargetScore;
const call = (state: HandState, seat: SeatIndex, scores: readonly number[]): Call =>
  bidWhistCall({ state: { ...state, standing: { scores, target } } as unknown as HandState, def: bidWhist, seat, rng: mulberry32(1) });

/** First-seat calls over 400 deals: how often the scores turn a pass into a bid, and a bid into a pass. */
function changes(scoresFor: (seat: SeatIndex) => readonly number[]): { opened: number; gaveUp: number } {
  let opened = 0;
  let gaveUp = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const state = dealHand(bidWhist, makeMatch(bidWhist, { targetScore: target }), mulberry32(seed));
    if (state.phase.kind !== 'auction') continue;
    const seat = state.phase.toCall;
    const level = call(state, seat, [0, 0, 0, 0]);
    const near = call(state, seat, scoresFor(seat));
    if (level.kind === 'pass' && near.kind === 'bid') opened++;
    if (level.kind === 'bid' && near.kind === 'pass') gaveUp++;
  }
  return { opened, gaveUp };
}
const sides = (seat: SeatIndex, ours: number, theirs: number): readonly number[] => [0, 1, 2, 3].map((s) => (s % 2 === seat % 2 ? ours : theirs));

describe('Bid Whist: the match in the bid', () => {
  it('the deal carries the match scores', () => {
    const state = dealHand(bidWhist, makeMatch(bidWhist, { targetScore: target }), mulberry32(3));
    expect(state.standing).toEqual({ scores: [0, 0, 0, 0], target });
  });

  it('a side one bid from going out bids hands it would pass', () => {
    const { opened, gaveUp } = changes((seat) => sides(seat, target - 3, 0));
    expect(opened).toBeGreaterThan(5);
    expect(gaveUp).toBe(0);
  });

  it('a side whose opponents are one bid from going out bids to keep the bid from them', () => {
    const { opened, gaveUp } = changes((seat) => sides(seat, 0, target - 3));
    expect(opened).toBeGreaterThan(5);
    expect(gaveUp).toBe(0);
  });

  it('a side that a failed bid would put out passes hands it would bid', () => {
    const { opened, gaveUp } = changes((seat) => sides(seat, 3 - target, 0));
    expect(gaveUp).toBeGreaterThan(5);
    expect(opened).toBe(0);
  });
});
