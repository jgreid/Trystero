// Pinochle bid by the match score (bots/pinochleBot.ts, `PinochleBidParams`
// goOut / block). The bidding side goes out first, so near the target the bid
// itself is worth having. Covers, over dealt hands: the deal's stamp of the
// match scores; a side its bid would take out, and a side whose opponents the
// least bid would take out, open hands they would pass with the scores level
// and never pass one they would bid.

import { describe, expect, it } from 'vitest';
import type { Call, HandState, SeatIndex } from '../src/core/types.js';
import { dealHand, makeMatch } from '../src/core/engine.js';
import { pinochle } from '../src/games/index.js';
import { mulberry32 } from '../src/modules/prng.js';
import { pinochleCall } from '../src/bots/pinochleBot.js';

const target = pinochle.defaultTargetScore;
const call = (state: HandState, seat: SeatIndex, scores: readonly number[]): Call =>
  pinochleCall({ state: { ...state, standing: { scores, target } } as unknown as HandState, def: pinochle, seat, rng: mulberry32(1) });
const sides = (seat: SeatIndex, ours: number, theirs: number): readonly number[] => [0, 1, 2, 3].map((s) => (s % 2 === seat % 2 ? ours : theirs));

/** First-seat calls over 400 deals: passes the scores turn into bids, and bids they turn into passes. */
function changes(ours: number, theirs: number): { opened: number; gaveUp: number } {
  let opened = 0;
  let gaveUp = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const state = dealHand(pinochle, makeMatch(pinochle, { targetScore: target }), mulberry32(seed));
    if (state.phase.kind !== 'auction') continue;
    const seat = state.phase.toCall;
    const level = call(state, seat, [0, 0, 0, 0]);
    const near = call(state, seat, sides(seat, ours, theirs));
    if (level.kind === 'pass' && near.kind === 'bid') opened++;
    if (level.kind === 'bid' && near.kind === 'pass') gaveUp++;
  }
  return { opened, gaveUp };
}

describe('Pinochle: the match in the bid', () => {
  it('the deal carries the match scores', () => {
    const state = dealHand(pinochle, makeMatch(pinochle, { targetScore: target }), mulberry32(3));
    expect(state.standing).toEqual({ scores: [0, 0, 0, 0], target });
  });

  it('a side its bid would take out opens hands it would pass', () => {
    const { opened, gaveUp } = changes(target - 250, 0);
    expect(opened).toBeGreaterThan(5);
    expect(gaveUp).toBe(0);
  });

  it('a side whose opponents the least bid would take out opens hands it would pass', () => {
    const { opened, gaveUp } = changes(0, target - 250);
    expect(opened).toBeGreaterThan(5);
    expect(gaveUp).toBe(0);
  });

  it('far from the target either way, the scores change nothing', () => {
    expect(changes(300, 400)).toEqual({ opened: 0, gaveUp: 0 });
  });
});
