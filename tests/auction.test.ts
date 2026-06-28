// Bridge auction state machine — call legality, termination, and the subtle
// "declarer = first of the contract side to name the strain" rule.

import { describe, expect, it } from 'vitest';
import {
  deriveContract,
  isAuctionComplete,
  isLegalCall,
  legalCalls,
} from '../src/modules/auction.js';
import type { AuctionPhase, Call, Partnerships, SeatedCall, SeatIndex, Strain } from '../src/core/types.js';

const P: Partnerships = [[0, 2], [1, 3]];

const phase = (over: Partial<AuctionPhase> = {}): AuctionPhase => ({
  kind: 'auction',
  toCall: 0,
  calls: [],
  standingBid: null,
  doubling: 'none',
  consecutivePasses: 0,
  ...over,
});

const bid = (level: 1 | 2 | 3 | 4 | 5 | 6 | 7, strain: Strain): Call => ({ kind: 'bid', level, strain });
const sc = (seat: SeatIndex, call: Call): SeatedCall => ({ seat, call });

describe('isLegalCall: bids must strictly exceed the standing bid', () => {
  const after1S = phase({ standingBid: { level: 1, strain: 'spades', by: 1 } });

  it('pass is always legal', () => {
    expect(isLegalCall(phase(), { kind: 'pass' }, 0, P)).toBe(true);
    expect(isLegalCall(after1S, { kind: 'pass' }, 0, P)).toBe(true);
  });
  it('higher strain at same level beats it (1NT > 1S)', () => {
    expect(isLegalCall(after1S, bid(1, 'notrump'), 0, P)).toBe(true);
  });
  it('lower strain at same level does not (1H < 1S)', () => {
    expect(isLegalCall(after1S, bid(1, 'hearts'), 0, P)).toBe(false);
  });
  it('higher level always beats it (2C > 1S)', () => {
    expect(isLegalCall(after1S, bid(2, 'clubs'), 0, P)).toBe(true);
  });
  it('any bid is legal when there is no standing bid', () => {
    expect(isLegalCall(phase(), bid(1, 'clubs'), 0, P)).toBe(true);
    expect(isLegalCall(phase(), bid(7, 'notrump'), 1, P)).toBe(true);
  });
});

describe('isLegalCall: double / redouble', () => {
  // Standing bid 1S by seat 1 (side 1), undoubled.
  const undoubled = phase({ standingBid: { level: 1, strain: 'spades', by: 1 }, doubling: 'none' });
  const doubled = phase({ standingBid: { level: 1, strain: 'spades', by: 1 }, doubling: 'doubled' });

  it('double is legal only over an opponent’s undoubled bid', () => {
    expect(isLegalCall(undoubled, { kind: 'double' }, 0, P)).toBe(true); // side 0 doubles side 1
    expect(isLegalCall(undoubled, { kind: 'double' }, 1, P)).toBe(false); // can't double own side
  });
  it('double is illegal when already doubled, or with no bid', () => {
    expect(isLegalCall(doubled, { kind: 'double' }, 0, P)).toBe(false);
    expect(isLegalCall(phase(), { kind: 'double' }, 0, P)).toBe(false);
  });
  it('redouble is legal only over own side’s doubled bid', () => {
    expect(isLegalCall(doubled, { kind: 'redouble' }, 1, P)).toBe(true); // side 1's bid was doubled
    expect(isLegalCall(doubled, { kind: 'redouble' }, 0, P)).toBe(false); // not our bid
  });
  it('redouble is illegal when not doubled', () => {
    expect(isLegalCall(undoubled, { kind: 'redouble' }, 1, P)).toBe(false);
  });
});

describe('legalCalls enumeration', () => {
  it('includes pass + double + bids above the standing bid, excludes redouble/lower bids', () => {
    const calls = legalCalls(phase({ standingBid: { level: 1, strain: 'spades', by: 1 } }), 0, P);
    const has = (c: Call) => calls.some((x) => JSON.stringify(x) === JSON.stringify(c));
    expect(has({ kind: 'pass' })).toBe(true);
    expect(has({ kind: 'double' })).toBe(true);
    expect(has({ kind: 'redouble' })).toBe(false);
    expect(has(bid(1, 'notrump'))).toBe(true);
    expect(has(bid(1, 'hearts'))).toBe(false);
    expect(has(bid(2, 'clubs'))).toBe(true);
  });
});

describe('isAuctionComplete', () => {
  it('four opening passes = passed out', () => {
    expect(isAuctionComplete(phase({ standingBid: null, consecutivePasses: 4 }))).toBe(true);
    expect(isAuctionComplete(phase({ standingBid: null, consecutivePasses: 3 }))).toBe(false);
  });
  it('three passes after a bid ends the auction', () => {
    const sb = { level: 4 as const, strain: 'spades' as Strain, by: 1 as SeatIndex };
    expect(isAuctionComplete(phase({ standingBid: sb, consecutivePasses: 3 }))).toBe(true);
    expect(isAuctionComplete(phase({ standingBid: sb, consecutivePasses: 2 }))).toBe(false);
  });
});

describe('deriveContract', () => {
  it('passed out → null', () => {
    const calls = [sc(0, { kind: 'pass' }), sc(1, { kind: 'pass' }), sc(2, { kind: 'pass' }), sc(3, { kind: 'pass' })];
    expect(deriveContract(calls, P)).toBeNull();
  });

  it('declarer is the FIRST of the side to name the strain (West bid 1S, East bid 4S → West declares)', () => {
    // Seats 1 & 3 are partners (side 1). Seat 1 bids 1S first; seat 3 bids 4S.
    const calls: SeatedCall[] = [
      sc(0, { kind: 'pass' }),
      sc(1, bid(1, 'spades')),
      sc(2, { kind: 'pass' }),
      sc(3, bid(4, 'spades')),
      sc(0, { kind: 'pass' }),
      sc(1, { kind: 'pass' }),
      sc(2, { kind: 'pass' }),
    ];
    const c = deriveContract(calls, P);
    expect(c).not.toBeNull();
    expect(c!.level).toBe(4);
    expect(c!.strain).toBe('spades');
    expect(c!.declarer).toBe(1); // first side-1 seat to name spades
    expect(c!.dummy).toBe(3);
    expect(c!.doubling).toBe('none');
  });

  it('captures doubling from a double after the final bid', () => {
    const calls: SeatedCall[] = [
      sc(1, bid(4, 'spades')),
      sc(2, { kind: 'double' }),
      sc(3, { kind: 'pass' }),
      sc(0, { kind: 'pass' }),
      sc(1, { kind: 'pass' }),
    ];
    const c = deriveContract(calls, P);
    expect(c!.doubling).toBe('doubled');
    expect(c!.declarer).toBe(1);
  });

  it('the last bid wins (a higher overcall clears prior contract + doubling)', () => {
    const calls: SeatedCall[] = [
      sc(0, bid(1, 'notrump')),
      sc(1, { kind: 'double' }),
      sc(2, bid(2, 'hearts')), // side 0, clears the double; new strain hearts
      sc(3, { kind: 'pass' }),
      sc(0, { kind: 'pass' }),
      sc(1, { kind: 'pass' }),
    ];
    const c = deriveContract(calls, P);
    expect(c!.strain).toBe('hearts');
    expect(c!.level).toBe(2);
    expect(c!.doubling).toBe('none');
    expect(c!.declarer).toBe(2); // first side-0 seat to name hearts
    expect(c!.dummy).toBe(0);
  });
});
