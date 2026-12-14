// Rook bid by the match score (bots/rookBot.ts, `RookBidParams` goOut /
// block). Covers, over dealt hands where the seat on the right has bid 95:
// the deal's stamp of the match scores; a side that the next bid would take
// to the target, and a side whose opponents' standing bid would take them
// there, bid on with hands they would pass with the scores level, and never
// pass one they would bid; far from the target the scores change nothing.

import { describe, expect, it } from 'vitest';
import type { Call, HandState, SeatIndex } from '../src/core/types.js';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { rook } from '../src/games/index.js';
import { mulberry32 } from '../src/modules/prng.js';
import { rookCall } from '../src/bots/rookBot.js';

const target = rook.defaultTargetScore;
const call = (state: HandState, seat: SeatIndex, scores: readonly number[]): Call =>
  rookCall({ state: { ...state, standing: { scores, target } } as unknown as HandState, def: rook, seat, rng: mulberry32(1) });
const sides = (seat: SeatIndex, ours: number, theirs: number): readonly number[] => [0, 1, 2, 3].map((s) => (s % 2 === seat % 2 ? ours : theirs));

/** The second seat's call over a bid of 95, on 400 deals: passes the scores turn into bids, and bids they turn into passes. */
function changes(ours: number, theirs: number): { bidOn: number; gaveUp: number } {
  let bidOn = 0;
  let gaveUp = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const dealt = dealHand(rook, makeMatch(rook, { targetScore: target }), mulberry32(seed));
    if (dealt.phase.kind !== 'auction') continue;
    const state = applyMove(rook, dealt, { kind: 'call', seat: dealt.phase.toCall, call: { kind: 'bid', level: 95, strain: 'notrump' } });
    if (state.phase.kind !== 'auction') continue;
    const seat = state.phase.toCall;
    const level = call(state, seat, [0, 0, 0, 0]);
    const near = call(state, seat, sides(seat, ours, theirs));
    if (level.kind === 'pass' && near.kind === 'bid') bidOn++;
    if (level.kind === 'bid' && near.kind === 'pass') gaveUp++;
  }
  return { bidOn, gaveUp };
}

describe('Rook: the match in the bid', () => {
  it('the deal carries the match scores', () => {
    const state = dealHand(rook, makeMatch(rook, { targetScore: target }), mulberry32(3));
    expect(state.standing).toEqual({ scores: [0, 0, 0, 0], target });
  });

  it('a side the bid would take out bids on with hands it would pass', () => {
    const { bidOn, gaveUp } = changes(target - 100, 0);
    expect(bidOn).toBeGreaterThan(5);
    expect(gaveUp).toBe(0);
  });

  it('a side whose opponents’ standing bid would take them out bids on with hands it would pass', () => {
    const { bidOn, gaveUp } = changes(0, target - 95);
    expect(bidOn).toBeGreaterThan(5);
    expect(gaveUp).toBe(0);
  });

  it('far from the target either way, the scores change nothing', () => {
    expect(changes(100, 150)).toEqual({ bidOn: 0, gaveUp: 0 });
  });
});
