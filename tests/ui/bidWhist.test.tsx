// Bid Whist at the table: the bid picker's row for each number (uptown,
// downtown, no trump), the naming step in the trump picker (a suit, or the
// direction after a no-trump bid), the goal bar and ledger printing the
// contract the game's way, the two jokers' labels, and the summary's books
// with a MADE / SET badge. Also the picker's small-screen window (three rows,
// "Higher bids"), which Bridge and Five Hundred share.
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { AuctionBox } from '../../src/ui/components/AuctionBox.js';
import { TrumpPicker } from '../../src/ui/components/TrumpPicker.js';
import { HandSummaryModal } from '../../src/ui/components/HandSummaryModal.js';
import { goalLine } from '../../src/ui/data/goalLine.js';
import { rankLabel } from '../../src/ui/data/cardLabels.js';
import { applyMove, dealHand, finalizeHand, makeMatch } from '../../src/core/engine.js';
import { bidWhist, fiveHundred } from '../../src/games/index.js';
import { buildDeck } from '../../src/modules/deck.js';
import { mulberry32 } from '../../src/modules/prng.js';
import type { BidDirection, Call, Card, HandState, Level, SeatIndex, TrumpCall } from '../../src/core/types.js';

const NAMES = ['You', 'West', 'North', 'East'] as const;
const bid = (level: Level, direction?: BidDirection): Call => ({ kind: 'bid', level, strain: 'notrump', ...(direction ? { direction } : {}) });
const pass: Call = { kind: 'pass' };
const fresh = (): HandState => dealHand(bidWhist, makeMatch(bidWhist), mulberry32(3));
const call = (s: HandState, k: Call): HandState => {
  if (s.phase.kind !== 'auction') throw new Error('not in the auction');
  return applyMove(bidWhist, s, { kind: 'call', seat: s.phase.toCall, call: k });
};
const won = (k: Call): HandState => [k, pass, pass, pass].reduce(call, fresh());
const trumpCall = (s: HandState, k: TrumpCall): HandState => {
  if (s.phase.kind !== 'trumpSelection') throw new Error('not naming');
  return applyMove(bidWhist, s, { kind: 'trumpCall', seat: s.phase.toAct, call: k });
};

/** Seat 1 bid `level` in spades uptown and its side won `tricks` of the twelve. */
function scored(level: Level, tricks: number): HandState {
  const filler: Card[] = [2, 3, 4, 5].map((rank) => ({ suit: 'clubs', rank, id: `clubs-${rank}` }));
  const s: HandState = {
    ...fresh(),
    trump: { suit: 'spades', ineligible: null },
    wonCards: [Array.from({ length: 12 - tricks }, () => filler).flat(), Array.from({ length: tricks }, () => filler).flat(), [], []],
    contract: { level, strain: 'spades', doubling: 'none', declarer: 1, dummy: 3, noDummy: true, direction: 'up' },
  };
  return { ...s, phase: { kind: 'scoring', result: bidWhist.scoring(s) } };
}

describe('the bid picker', () => {
  it('has a row for each number: uptown, downtown, no trump', () => {
    const s = call(fresh(), bid(4, 'up'));
    if (s.phase.kind !== 'auction') throw new Error('expected the auction');
    render(<AuctionBox def={bidWhist} state={s} seat={s.phase.toCall} onCall={() => {}} />);
    const picker = screen.getByRole('group', { name: 'Auction call picker' });
    const names = within(picker).getAllByRole('button').map((b) => b.getAttribute('aria-label'));
    expect(names.slice(0, 7)).toEqual([
      'Bid 3 uptown (not available)',
      'Bid 3 downtown (not available)',
      'Bid 3 no trump (not available)',
      'Bid 4 uptown (not available)',
      'Bid 4 downtown (not available)',
      'Bid 4 no trump',
      'Bid 5 uptown',
    ]);
    expect(names).toHaveLength(17);
    expect(names.slice(15)).toEqual(['Higher bids', 'Pass']);
  });

  it('on a small screen shows the three lowest rows with a bid open; "Higher bids" brings the rest', () => {
    const s = call(fresh(), bid(4, 'up'));
    if (s.phase.kind !== 'auction') throw new Error('expected the auction');
    render(<AuctionBox def={bidWhist} state={s} seat={s.phase.toCall} onCall={() => {}} />);
    const picker = screen.getByRole('group', { name: 'Auction call picker' });
    // jsdom applies no stylesheet: `max-lg:hidden` is the class that takes a row off a phone.
    const offPhone = (label: string): boolean => within(picker).getByRole('button', { name: label }).parentElement!.className.includes('max-lg:hidden');
    expect(offPhone('Bid 3 uptown (not available)')).toBe(true); // a dead row
    expect(offPhone('Bid 4 no trump')).toBe(false);
    expect(offPhone('Bid 6 uptown')).toBe(false);
    expect(offPhone('Bid 7 uptown')).toBe(true);
    const higher = within(picker).getByRole('button', { name: 'Higher bids' });
    expect(higher.className).toContain('lg:hidden'); // a wide screen shows every row and no toggle
    fireEvent.click(higher);
    expect(offPhone('Bid 7 uptown')).toBe(false);
    expect(higher.getAttribute('aria-expanded')).toBe('true');
  });

  it('takes Pass away from a stuck dealer', () => {
    const stuck = [pass, pass, pass].reduce(call, fresh());
    render(<AuctionBox def={bidWhist} state={stuck} seat={stuck.dealer} onCall={() => {}} />);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Pass (not available)' }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Bid 3 downtown' }).disabled).toBe(false);
  });
});

describe('naming', () => {
  it('after a trump bid the bidder is offered the four suits, and no Pass', () => {
    const s = won(bid(4, 'down'));
    const called: TrumpCall[] = [];
    render(<TrumpPicker state={s} seat={s.contract!.declarer} onCall={(k) => called.push(k)} />);
    expect(screen.getByText('Name trump (downtown)')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /pass/i })).toBeNull();
    screen.getByRole('button', { name: 'Name Hearts' }).click();
    expect(called).toEqual([{ kind: 'name', suit: 'hearts' }]);
  });

  it('after a no-trump bid the bidder is asked which way', () => {
    const s = won(bid(3));
    const called: TrumpCall[] = [];
    render(<TrumpPicker state={s} seat={s.contract!.declarer} onCall={(k) => called.push(k)} />);
    expect(screen.getByText('No trump: which way?')).toBeTruthy();
    screen.getByRole('button', { name: 'Downtown: low cards win' }).click();
    expect(called).toEqual([{ kind: 'direction', direction: 'down' }]);
  });

  it('then the kitty: eighteen cards to choose six discards from', () => {
    const s = trumpCall(won(bid(3)), { kind: 'direction', direction: 'up' });
    render(<TrumpPicker state={s} seat={s.contract!.declarer} onCall={() => {}} />);
    expect(screen.getByText('Discard 6 more')).toBeTruthy();
    expect(screen.getAllByRole('button')).toHaveLength(18);
  });
});

describe('the goal bar and the cards', () => {
  const input = (hand: HandState) => ({ gameId: 'bidWhist' as const, def: bidWhist, hand, viewerSeat: 0 as SeatIndex, playerNames: NAMES, tricksWon: [0, 0, 0, 0] as [number, number, number, number] });

  it('prints the contract the game’s way and counts tricks at the table (the kitty is a book already)', () => {
    const named = trumpCall(won(bid(4, 'down')), { kind: 'name', suit: 'hearts' });
    const declarer = named.contract!.declarer;
    const line = goalLine({ ...input(named), viewerSeat: declarer });
    expect(line.title).toBe(`4♥ downtown by you · need 9`);
    const defending = goalLine({ ...input(named), viewerSeat: ((declarer + 1) % 4) as SeatIndex });
    expect(defending.title).toContain('set it with 4');
  });

  it('labels the two jokers apart, and leaves a single joker as it was', () => {
    const jokers = buildDeck(bidWhist.deck).filter((k) => k.suit === 'joker');
    expect(jokers.map(rankLabel)).toEqual(['LJ', 'BJ']);
    expect(buildDeck(fiveHundred.deck).filter((k) => k.suit === 'joker').map(rankLabel)).toEqual(['Jo']);
  });
});

describe('the hand summary', () => {
  function summary(level: Level, tricks: number) {
    const hand = scored(level, tricks);
    if (hand.phase.kind !== 'scoring') throw new Error('expected scoring');
    const match = finalizeHand(bidWhist, hand, makeMatch(bidWhist));
    render(
      <HandSummaryModal gameId="bidWhist" result={hand.phase.result} match={match} playerNames={[...NAMES]} gameOver={false} winnerSeats={null} onContinue={() => {}} />,
    );
    return hand.phase.result;
  }

  it('a made bid: the books, the kitty among them, and the score', () => {
    const result = summary(4, 10);
    expect(screen.getByText('made')).toBeTruthy();
    const rows = within(screen.getByRole('table', { name: 'Books' })).getAllByRole('row').map((r) => r.textContent);
    expect(rows).toEqual(['West & East11 books of the 10 bid10 tricks and the kitty', 'You & North2 booksno score for defending']);
    expect(result.handScores).toEqual([0, 5, 0, 5]);
  });

  it('a bid that falls short is set', () => {
    const result = summary(4, 8);
    expect(screen.getByText('set')).toBeTruthy();
    expect(result.handScores).toEqual([0, -4, 0, -4]);
  });
});
