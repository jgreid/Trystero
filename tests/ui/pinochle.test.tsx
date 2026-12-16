// Pinochle at the table: the bid picker's ladder (the five lowest bids still
// open, steps to walk higher, the hand's meld in each suit), the trump
// picker's meld note, the hand sorted with the ten next to the ace, the goal
// bar's line through the hand (naming, the exchange, tricks needed, made and
// set), each seat's meld on its plate, the score column's bid-and-meld panel,
// the pass picker telling the bidder what partner sent, the summary's
// breakdown, and the hint for a card held back by the rule to head the trick.
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { AuctionBox } from '../../src/ui/components/AuctionBox.js';
import { TrumpPicker } from '../../src/ui/components/TrumpPicker.js';
import { PassPicker } from '../../src/ui/components/PassPicker.js';
import PinochleBoard from '../../src/ui/components/PinochleBoard.js';
import { HandSummaryModal } from '../../src/ui/components/HandSummaryModal.js';
import { goalLine, seatStat, type GoalInput } from '../../src/ui/data/goalLine.js';
import { handStory } from '../../src/ui/data/handStory.js';
import { dimReason } from '../../src/ui/data/playHints.js';
import { sortHandForDisplay, tenHigh } from '../../src/ui/data/cardLabels.js';
import { applyMove, dealHand, finalizeHand, makeMatch } from '../../src/core/engine.js';
import { hearts, pinochle } from '../../src/games/index.js';
import { NO_PASSING, meldOf } from '../../src/modules/pinochle.js';
import { mulberry32 } from '../../src/modules/prng.js';
import type { Call, Card, CompletedTrick, HandState, MeldShow, SeatIndex, StandardSuit } from '../../src/core/types.js';

const NAMES = ['You', 'West', 'North', 'East'] as const;
const SEATS = [0, 1, 2, 3] as const satisfies readonly SeatIndex[];
const c = (suit: StandardSuit, rank: number, copy = 0): Card => ({ suit, rank, id: `${suit}-${rank}-c${copy}` });
const bid = (points: number): Call => ({ kind: 'bid', level: points, strain: 'notrump' });
const pass: Call = { kind: 'pass' };
const fresh = (on: Readonly<Record<string, boolean>> = {}): HandState => dealHand(pinochle, makeMatch(pinochle, { houseRules: on }), mulberry32(3));
const call = (s: HandState, k: Call): HandState => {
  if (s.phase.kind !== 'auction') throw new Error('not in the auction');
  return applyMove(pinochle, s, { kind: 'call', seat: s.phase.toCall, call: k });
};
/** West opens `points` and is left in it. */
const won = (points = 300, on: Readonly<Record<string, boolean>> = {}): HandState => [bid(points), pass, pass, pass].reduce(call, fresh(on));
const name = (s: HandState, suit: StandardSuit): HandState => {
  if (s.phase.kind !== 'trumpSelection') throw new Error('not naming');
  return applyMove(pinochle, s, { kind: 'trumpCall', seat: s.phase.toAct, call: { kind: 'name', suit } });
};
const input = (hand: HandState, viewerSeat: SeatIndex = 0): GoalInput => ({
  gameId: 'pinochle',
  def: pinochle,
  hand,
  viewerSeat,
  playerNames: [...NAMES] as [string, string, string, string],
  tricksWon: [0, 0, 0, 0],
});
const meld = (points: number): MeldShow => ({ cards: [], points, items: points > 0 ? [{ name: 'Run', points, cards: [] }] : [] });
/** In play with West the bidder at 300 in spades; meld West 120, You 60; `tens` ten-point cards in tricks West has won. */
function playing(tens: number, mine = 0): HandState {
  const base = name(won(300, { [NO_PASSING]: true }), 'spades');
  const trick = (winner: SeatIndex, n: number): CompletedTrick =>
    ({ plays: SEATS.map((seat, i) => ({ seat, card: i < n ? c('hearts', 14) : c('hearts', 9) })), winner, leadSuit: 'hearts', trumpSuit: 'spades' }) satisfies CompletedTrick;
  const tricks: CompletedTrick[] = [];
  for (let left = tens; left > 0; left -= 4) tricks.push(trick(1, Math.min(4, left)));
  for (let left = mine; left > 0; left -= 4) tricks.push(trick(0, Math.min(4, left)));
  return { ...base, melds: [meld(60), meld(120), meld(0), meld(0)], completedTricks: tricks };
}

describe('the bid picker', () => {
  it('shows the five lowest bids still open, and steps up the ladder', () => {
    const s = call(fresh(), bid(250));
    if (s.phase.kind !== 'auction') throw new Error('expected the auction');
    render(<AuctionBox def={pinochle} state={s} seat={s.phase.toCall} onCall={() => {}} />);
    const picker = screen.getByRole('group', { name: 'Auction call picker' });
    const bids = () => within(picker).getAllByRole('button', { name: /^Bid \d+$/ }).map((b) => b.textContent);
    expect(bids()).toEqual(['260', '270', '280', '290', '300']);
    expect((within(picker).getByRole('button', { name: 'Lower bids' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(picker).getByRole('button', { name: 'Higher bids' }));
    expect(bids()).toEqual(['310', '320', '330', '340', '350']);
    fireEvent.click(within(picker).getByRole('button', { name: 'Lower bids' }));
    expect(bids()).toEqual(['260', '270', '280', '290', '300']);
    expect(within(picker).getByRole('button', { name: 'Pass' })).toBeTruthy();
  });

  it('prices the caller’s own hand in each suit, and so does the trump picker', () => {
    const s = fresh();
    if (s.phase.kind !== 'auction') throw new Error('expected the auction');
    const seat = s.phase.toCall;
    const note = pinochle.auction!.handNote!(s.hands[seat]);
    expect(note).toMatch(/^Your meld · ♣ \d+ · ♦ \d+ · ♥ \d+ · ♠ \d+$/);
    const { unmount } = render(<AuctionBox def={pinochle} state={s} seat={seat} onCall={() => {}} />);
    expect(screen.getByText(note)).toBeTruthy();
    unmount();
    const naming = won();
    const bidder = naming.contract!.declarer;
    const mine = pinochle.auction!.handNote!(naming.hands[bidder]);
    const calls: unknown[] = [];
    render(<TrumpPicker state={naming} seat={bidder} onCall={(k) => calls.push(k)} note={mine} />);
    expect(screen.getByText(mine)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Name Hearts' }));
    expect(calls).toEqual([{ kind: 'name', suit: 'hearts' }]);
  });
});

describe('the hand', () => {
  it('sorts the ten between the king and the ace, for Pinochle only', () => {
    const hand = [c('hearts', 10), c('hearts', 14), c('hearts', 13), c('hearts', 9)];
    expect(sortHandForDisplay(hand, tenHigh(pinochle)).map((x) => x.rank)).toEqual([9, 13, 10, 14]);
    expect(sortHandForDisplay(hand, tenHigh(hearts)).map((x) => x.rank)).toEqual([9, 10, 13, 14]);
  });

  it('says why a low card is held back: the trick must be headed, or trumped', () => {
    const base = name(won(300, { [NO_PASSING]: true }), 'spades');
    const at = (hand: readonly Card[], led: Card): HandState => ({
      ...base,
      hands: [hand, base.hands[1], base.hands[2], base.hands[3]],
      phase: { kind: 'playing', trick: { leadSuit: led.suit, plays: [{ seat: 3, card: led }] }, currentPlayer: 0, tricksPlayed: 0 },
    });
    expect(dimReason(pinochle, at([c('hearts', 14), c('hearts', 9), c('clubs', 9)], c('hearts', 13)), 0)).toBe('Must follow ♥ and beat the trick');
    expect(dimReason(pinochle, at([c('spades', 9), c('clubs', 9)], c('hearts', 13)), 0)).toBe('No ♥: you must trump');
    expect(dimReason(pinochle, at([c('hearts', 12), c('clubs', 9)], c('hearts', 13)), 0)).toBe('Must follow ♥');
  });
});

describe('the goal bar and the seats', () => {
  it('follows the hand from the bid to the play', () => {
    const naming = won();
    expect(goalLine(input(naming)).title).toBe('300 by West · naming trumps');
    expect(goalLine(input(naming, 1)).title).toBe('300 by you · name trumps');
    const exchange = name(naming, 'spades');
    expect(goalLine(input(exchange)).title).toBe('300 in ♠ by West · partners exchange four cards');
    expect(goalLine(input(exchange)).turn).toBe('East to pass');
    expect(goalLine(input(exchange, 3)).turn).toBe('Choose 4 cards to pass');
    expect(seatStat(input(exchange), 1)).toBe('bid 300');
  });

  it('in play: what the bidders still need from the tricks, with the meld on each plate', () => {
    const s = playing(7);
    const line = goalLine(input(s));
    expect(line.title).toBe('300 in ♠ by West · 70 of 180 in tricks');
    expect(line.details).toEqual(['Trump ♠', 'Meld: theirs 120, yours 60', 'Your tricks 0', 'take a point to keep your meld']);
    expect(line.moment ?? null).toBeNull();
    expect(goalLine(input(s, 1)).details[1]).toBe('Meld: yours 120, theirs 60');
    // The meld is the seat's figure while it lies on the table; once a trick is turned the seat says nothing
    // (the goal bar keeps both sides' meld), so the plate is not a second scoreboard all hand.
    expect(seatStat(input(playing(0)), 1)).toBe('meld 120');
    // (The fixture stands at the scoring phase, where the meld is shown again; the seat's figure reads only the phase's kind.)
    const inPlay = { ...s, phase: { kind: 'playing' } as HandState['phase'] };
    expect(seatStat(input(inPlay), 1)).toBe('');
    expect(seatStat(input(s), 1)).toBe('meld 120');
  });

  it('calls the hand the moment it is settled', () => {
    expect(goalLine(input(playing(18))).moment).toEqual({ text: 'They made it', good: false });
    expect(goalLine(input(playing(18), 3)).moment).toEqual({ text: 'Made it', good: true });
    // 80 to the defenders leaves 170 at most: ten short of the 180 needed.
    expect(goalLine(input(playing(4, 8))).moment).toEqual({ text: 'Set it!', good: true });
    expect(goalLine(input(playing(4, 7))).moment ?? null).toBeNull();
  });
});

describe('the score column', () => {
  it('lists each side’s meld and trick points, and what every seat showed', () => {
    const base = playing(7);
    const shown = meldOf([c('spades', 13), c('spades', 12), c('spades', 9)], 'spades');
    render(<PinochleBoard state={{ ...base, melds: [shown, meld(120), meld(0), meld(0)] }} playerNames={[...NAMES]} viewerSeat={0} def={pinochle} />);
    const panel = screen.getByRole('region', { name: 'Bid and meld' });
    const rows = within(panel).getAllByRole('row').map((r) => r.textContent);
    expect(rows).toEqual(['SideMeldTricksSum', 'Your side50050', 'Opponents ★12070190']);
    expect(within(panel).getByText(/needs 180 of the 250 in tricks to make 300/)).toBeTruthy();
    expect(within(panel).getByLabelText('You’s meld cards'.replace('’', "'")).textContent).toBe('9♠Q♠K♠');
    expect(panel.textContent).toContain('Royal marriage, Nine of trumps');
  });
});

describe('the exchange', () => {
  it('tells the bidder what partner sent', () => {
    const named = name(won(), 'hearts');
    const bidder = named.contract!.declarer;
    const partner = ((bidder + 2) % 4) as SeatIndex;
    const sent = named.hands[partner].slice(0, 4);
    const mid = applyMove(pinochle, named, { kind: 'passSelect', seat: partner, cards: sent });
    render(<PassPicker def={pinochle} state={mid} viewerSeat={bidder} receiverName="East" onCommit={() => {}} />);
    expect(screen.getByRole('group', { name: 'Pass 4 cards' }).textContent).toContain('East sent you');
    expect(screen.getAllByRole('button', { name: /^Pass / })).toHaveLength(16);
  });
});

describe('the hand summary', () => {
  function summary(s: HandState) {
    const hand: HandState = { ...s, phase: { kind: 'scoring', result: pinochle.scoring(s) } };
    if (hand.phase.kind !== 'scoring') throw new Error('unreachable');
    const match = finalizeHand(pinochle, hand, makeMatch(pinochle));
    render(<HandSummaryModal gameId="pinochle" result={hand.phase.result} match={match} playerNames={[...NAMES]} gameOver={false} winnerSeats={null} onContinue={() => {}} />);
    return hand;
  }
  // The score sheet, a side a line: each column's cell for that line (the bar's cell is empty).
  const rows = () => [1, 2].map((line) => [...document.querySelectorAll('.t-tally-col')].map((col) => col.children[line]!.textContent).join('|'));

  it('a set bid: the sum, what was scored, and how short it fell', () => {
    const hand = summary(playing(7, 17));
    expect(screen.getByText('set')).toBeTruthy();
    // 24 ten-point cards in all; the last trick is not among the nine recorded, so no ten for it.
    expect(rows()).toEqual(['You & North|60|170||0 + 230 =|230', 'West & East110 short: set|120|70||0 - 300 =|-300']);
    expect(handStory({ gameId: 'pinochle', def: pinochle, hand, viewerSeat: 0, playerNames: NAMES })).toBe('West bid 300 and was set, 110 short.');
  });

  it('a made bid against defenders who took nothing', () => {
    const hand = summary(playing(24));
    expect(screen.getByText('made')).toBeTruthy();
    expect(rows()).toEqual(['You & Northtook no point: meld lost|60|0|||0', 'West & Eastmade the bid|120|240||0 + 360 =|360']);
    expect(handStory({ gameId: 'pinochle', def: pinochle, hand, viewerSeat: 0, playerNames: NAMES })).toBe('West bid 300 and made it: 120 in meld and 240 in tricks.');
  });
});
