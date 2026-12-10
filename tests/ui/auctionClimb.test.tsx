// The auction as a climb (the data deep dive, 2026-12-10): `auctionClimb`
// gives each bid a height in bidding order, a double the height of the bid it
// doubles and a pass none; `AuctionClimb` draws it only once a bid stands and
// only where it has room, and says the whole auction in its label.

import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { auctionClimb } from '../../src/ui/data/auctionClimb.js';
import AuctionClimb from '../../src/ui/components/AuctionClimb.js';
import { GAMES } from '../../src/games/index.js';
import type { Call, Level, SeatIndex, SeatedCall, Strain } from '../../src/core/types.js';

const bid = (seat: SeatIndex, level: number, strain: Strain): SeatedCall => ({ seat, call: { kind: 'bid', level: level as Level, strain } as Call });
const pass = (seat: SeatIndex): SeatedCall => ({ seat, call: { kind: 'pass' } as Call });
const double = (seat: SeatIndex): SeatedCall => ({ seat, call: { kind: 'double' } as Call });

describe('auctionClimb', () => {
  it('has no standing bid and no heights before the first bid', () => {
    const c = auctionClimb([pass(0), pass(1)]);
    expect(c.standing).toBeNull();
    expect(c.calls.map((x) => x.height)).toEqual([null, null]);
  });

  it('orders heights as the bidding orders the bids', () => {
    const strains: Strain[] = ['clubs', 'diamonds', 'hearts', 'spades', 'notrump'];
    const calls = [1, 2, 3].flatMap((level) => strains.map((s, i) => bid((i % 4) as SeatIndex, level, s)));
    const heights = auctionClimb(calls).calls.map((x) => x.height!);
    for (let i = 1; i < heights.length; i++) expect(heights[i]!).toBeGreaterThan(heights[i - 1]!);
  });

  it('puts a double at the height of the bid it doubles, and names the standing bid', () => {
    const c = auctionClimb([bid(0, 1, 'notrump'), bid(1, 2, 'spades'), pass(2), double(3)]);
    expect(c.standing).toBe(1);
    expect(c.calls[3]!.height).toBe(c.calls[1]!.height);
    expect(c.calls[2]!.height).toBeNull();
  });

  it('frames the bids with whole levels and a level of headroom', () => {
    const c = auctionClimb([bid(0, 1, 'notrump'), bid(1, 2, 'spades')]);
    expect(c.lo).toBe(1);
    expect(c.hi).toBe(3);
    expect(c.rules).toEqual([1, 2, 3]);
  });

  it('rules no levels when the bids span too many to read (points, not levels)', () => {
    const c = auctionClimb([bid(0, 25 as Level, 'notrump'), bid(1, 40 as Level, 'notrump')]);
    expect(c.rules).toEqual([]);
  });
});

describe('AuctionClimb', () => {
  const letter = (s: SeatIndex): string => (s === 0 ? 'You' : ['', 'W', 'N', 'E'][s]!);
  const pairs = GAMES.bridge.partnerships;

  it('draws nothing before a bid stands', () => {
    render(<AuctionClimb calls={[pass(0)]} toCall={1} viewerSeat={0} seatLetter={letter} partnerships={pairs} />);
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('says the auction in order and marks the seat to call', () => {
    render(<AuctionClimb calls={[bid(0, 1, 'notrump'), bid(1, 2, 'spades'), pass(2)]} toCall={3} viewerSeat={0} seatLetter={letter} partnerships={pairs} />);
    const img = screen.getByRole('img');
    expect(img.getAttribute('aria-label')).toMatch(/^The auction so far: You 1NT, W 2♠, N Pass$/);
    expect(img.textContent).toContain('E?');
    // One point per bid, and a ring for the call to come.
    expect(img.querySelectorAll('circle')).toHaveLength(3);
  });

  it('flags the viewer\'s own turn, which a phone uses to stand it down', () => {
    render(<AuctionClimb calls={[bid(1, 1, 'hearts')]} toCall={0} viewerSeat={0} seatLetter={letter} partnerships={pairs} />);
    expect(screen.getByRole('img').hasAttribute('data-mine')).toBe(true);
  });
});
