// Pitch at the table: the bid picker's single row of suitless bids (gated by
// the game's own legal calls, the dealer's steal included), the goal bar's
// line, the summary's four points with a MADE / SET BACK badge, and the
// one-sentence story of the hand.
import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { AuctionBox } from '../../src/ui/components/AuctionBox.js';
import { HandSummaryModal } from '../../src/ui/components/HandSummaryModal.js';
import { goalLine, raceLine } from '../../src/ui/data/goalLine.js';
import { handStory } from '../../src/ui/data/handStory.js';
import { callLabel } from '../../src/ui/data/auctionLedger.js';
import { applyMove, dealHand, finalizeHand, makeMatch } from '../../src/core/engine.js';
import { pitch } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import type { Call, Card, CompletedTrick, HandState, SeatIndex } from '../../src/core/types.js';

const NAMES = ['You', 'West', 'North', 'East'] as const;
const c = (suit: Card['suit'], rank: number): Card => ({ suit, rank, id: `${suit}-${rank}` });
const bid = (level: 2 | 3 | 4 | 5): Call => ({ kind: 'bid', level, strain: 'notrump' });
const fresh = (): HandState => dealHand(pitch, makeMatch(pitch), mulberry32(3));
const call = (s: HandState, k: Call): HandState => {
  if (s.phase.kind !== 'auction') throw new Error('not in the auction');
  return applyMove(pitch, s, { kind: 'call', seat: s.phase.toCall, call: k });
};

/** West (seat 1) pitched hearts on a bid of `level`; side 1 wins High, Low and Jack, side 0 wins Game. */
function scored(level: 2 | 3 | 4): HandState {
  const tricks: CompletedTrick[] = [
    { winner: 1, leadSuit: 'hearts', trumpSuit: 'hearts', plays: [1, 2, 3, 0].map((seat, i) => ({ seat: seat as SeatIndex, card: [c('hearts', 14), c('hearts', 3), c('hearts', 11), c('hearts', 9)][i]! })) },
    { winner: 0, leadSuit: 'clubs', trumpSuit: 'hearts', plays: [1, 2, 3, 0].map((seat, i) => ({ seat: seat as SeatIndex, card: [c('clubs', 10), c('clubs', 4), c('clubs', 2), c('clubs', 14)][i]! })) },
  ];
  const s: HandState = {
    ...fresh(),
    trump: { suit: 'hearts', ineligible: null },
    completedTricks: tricks,
    contract: { level, strain: 'notrump', doubling: 'none', declarer: 1, dummy: 3, noDummy: true },
  };
  return { ...s, phase: { kind: 'scoring', result: pitch.scoring(s) } };
}

describe('the bid picker', () => {
  it('lays the bids out in one row, by name, with no suits', () => {
    const s = call(fresh(), bid(3));
    if (s.phase.kind !== 'auction') throw new Error('expected the auction');
    render(<AuctionBox def={pitch} state={s} seat={s.phase.toCall} onCall={() => {}} />);
    const picker = screen.getByRole('group', { name: 'Auction call picker' });
    const names = within(picker).getAllByRole('button').map((b) => b.getAttribute('aria-label'));
    expect(names).toEqual(['Bid 2 (not available)', 'Bid 3 (not available)', 'Bid 4', 'Bid Smudge', 'Pass']);
  });

  it('lets the dealer match the high bid, and takes Pass away when the dealer is stuck', () => {
    const steal = [bid(2), { kind: 'pass' } as Call, bid(3)].reduce(call, fresh());
    const { unmount } = render(<AuctionBox def={pitch} state={steal} seat={steal.dealer} onCall={() => {}} />);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Bid 3' }).disabled).toBe(false);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Bid 2 (not available)' }).disabled).toBe(true);
    unmount();
    const stuck = [1, 2, 3].reduce((s) => call(s, { kind: 'pass' }), fresh());
    render(<AuctionBox def={pitch} state={stuck} seat={stuck.dealer} onCall={() => {}} />);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Pass (not available)' }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Bid 2' }).disabled).toBe(false);
  });

  it('the ledger prints a bid the game’s way', () => {
    expect(callLabel(bid(3), pitch.auction!.bidLabel).text).toBe('3');
    expect(callLabel(bid(5), pitch.auction!.bidLabel).text).toBe('Smudge');
  });
});

describe('the goal bar', () => {
  const input = (hand: HandState) => ({ gameId: 'pitch' as const, def: pitch, hand, viewerSeat: 0 as SeatIndex, playerNames: NAMES, tricksWon: [1, 1, 0, 0] as [number, number, number, number] });

  it('says who bid what and what the viewer’s side must do, with trump and the Game count', () => {
    const line = goalLine(input(scored(3)));
    expect(line.title).toBe('West bid 3 · keep them under 3 of the 4 points');
    expect(line.details).toEqual(expect.arrayContaining(['Trump ♥', 'Game 14 to 5', 'They have the jack']));
    expect(line.progress).toBeNull();
  });

  it('before the pitch, says the first card names trump', () => {
    const s = [bid(2), { kind: 'pass' } as Call, { kind: 'pass' } as Call, { kind: 'pass' } as Call].reduce(call, fresh());
    expect(goalLine(input(s)).details).toContain('The first card led names trump');
  });

  it('a side at the target is told it must make a bid to go out', () => {
    const line = raceLine({ ...input(scored(3)), match: { scores: [22, 17, 22, 17], target: 21 } });
    expect(line).toBe("Your side can go out on a made bid · West's side needs 4");
  });
});

describe('the hand summary', () => {
  function summary(level: 2 | 3 | 4) {
    const hand = scored(level);
    if (hand.phase.kind !== 'scoring') throw new Error('expected scoring');
    const match = finalizeHand(pitch, hand, makeMatch(pitch));
    render(
      <HandSummaryModal gameId="pitch" result={hand.phase.result} match={match} playerNames={[...NAMES]} gameOver={false} winnerSeats={null} onContinue={() => {}} />,
    );
    return hand;
  }

  it('a made bid: the four points and who won each', () => {
    summary(3);
    expect(screen.getByText('made')).toBeTruthy();
    const rows = within(screen.getByRole('table', { name: 'The four points' })).getAllByRole('row').map((r) => r.textContent);
    expect(rows).toEqual(['HighA♥West & East', 'Low3♥West & East', 'JackJ♥West & East', 'Game14 to 5You & North']);
  });

  it('a bid that falls short is set back', () => {
    const hand = summary(4);
    expect(screen.getByText('set back')).toBeTruthy();
    if (hand.phase.kind !== 'scoring') throw new Error('expected scoring');
    expect(hand.phase.result.handScores).toEqual([1, -4, 1, -4]);
  });

  it('the story names the bid and the points behind it', () => {
    const story = (level: 2 | 3 | 4) => handStory({ gameId: 'pitch', def: pitch, hand: scored(level), viewerSeat: 0, playerNames: NAMES });
    expect(story(3)).toBe('West bid 3 and made it: High, Low and Jack.');
    expect(story(4)).toBe('West bid 4 and was set back, winning only High, Low and Jack.');
  });
});
