// Rook at the table: the pack's own face (a number in its colour, the Rook
// Bird, colours said in words and never as French suits), the discard of
// five from fourteen and the naming of a colour in the trump picker, the goal
// bar's line through the hand (the nest, the naming, points toward the bid,
// made and set the moment they are settled), the hint for a card that must
// follow, the summary's breakdown and the hand's one-line story. Every other
// game keeps the French face: the pack is set from the game in play.
import { afterEach, describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { PlayingCard } from '../../src/ui/components/PlayingCard.js';
import { TrumpPicker } from '../../src/ui/components/TrumpPicker.js';
import { HandSummaryModal } from '../../src/ui/components/HandSummaryModal.js';
import { goalLine, seatStat, type GoalInput } from '../../src/ui/data/goalLine.js';
import { handStory } from '../../src/ui/data/handStory.js';
import { SUIT_NAME, SUIT_SYM, packFace, rankLabel, setPack, suitWord } from '../../src/ui/data/cardLabels.js';
import { applyMove, dealHand, finalizeHand, makeMatch } from '../../src/core/engine.js';
import { hearts, rook } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import type { Call, Card, CompletedTrick, HandState, SeatIndex, StandardSuit } from '../../src/core/types.js';

const NAMES = ['You', 'West', 'North', 'East'] as const;
const SEATS = [0, 1, 2, 3] as const satisfies readonly SeatIndex[];
const c = (suit: StandardSuit, rank: number): Card => ({ suit, rank, id: `${suit}-${rank}` });
const BIRD: Card = { suit: 'joker', rank: 15, id: 'joker-1' };
const pass: Call = { kind: 'pass' };
const fresh = (): HandState => dealHand(rook, makeMatch(rook), mulberry32(3));
const call = (s: HandState, k: Call): HandState => {
  if (s.phase.kind !== 'auction') throw new Error('not in the auction');
  return applyMove(rook, s, { kind: 'call', seat: s.phase.toCall, call: k });
};
/** The first seat (West: South deals) holds the bid at `points`, the nest in hand. */
const won = (points = 85): HandState => [{ kind: 'bid', level: points, strain: 'notrump' } as Call, pass, pass, pass].reduce(call, fresh());
const laidAway = (s0: HandState): HandState => {
  let s = s0;
  for (let i = 0; i < 5; i++) {
    if (s.phase.kind !== 'trumpSelection') throw new Error('not discarding');
    s = applyMove(rook, s, { kind: 'trumpCall', seat: s.phase.toAct, call: { kind: 'discard', card: s.hands[s.phase.toAct][0]! } });
  }
  return s;
};
const named = (suit: StandardSuit, points = 85): HandState => {
  const s = laidAway(won(points));
  if (s.phase.kind !== 'trumpSelection') throw new Error('not naming');
  return applyMove(rook, s, { kind: 'trumpCall', seat: s.phase.toAct, call: { kind: 'name', suit } });
};
const input = (hand: HandState, viewerSeat: SeatIndex = 0): GoalInput => ({
  gameId: 'rook',
  def: rook,
  hand,
  viewerSeat,
  playerNames: [...NAMES] as [string, string, string, string],
  tricksWon: [0, 0, 0, 0],
});
/** A trick of four cards worth `points` (tens and fives of a side colour), won by `winner`. */
const trick = (winner: SeatIndex, cards: readonly Card[]): CompletedTrick => ({ plays: SEATS.map((seat, i) => ({ seat, card: cards[i]! })), winner, leadSuit: 'hearts', trumpSuit: 'spades' });
const thirty = [c('hearts', 14), c('hearts', 10), c('diamonds', 10), c('hearts', 6)];
const blank = [c('hearts', 7), c('hearts', 8), c('hearts', 9), c('hearts', 11)];

afterEach(() => setPack(null));

describe('the pack', () => {
  it('says colours in words and the bird by name, at Rook only', () => {
    expect(packFace()).toBe('french');
    expect(SUIT_SYM.hearts).toBe('♥');
    setPack(rook);
    expect(packFace()).toBe('rook');
    expect([SUIT_NAME.hearts, SUIT_NAME.diamonds, SUIT_NAME.clubs, SUIT_NAME.spades]).toEqual(['Red', 'Yellow', 'Green', 'Black']);
    expect(suitWord('clubs')).toBe('green');
    expect(rankLabel(c('hearts', 14))).toBe('14');
    expect(rankLabel(BIRD)).toBe('Rook');
    setPack(hearts);
    expect(packFace()).toBe('french');
    expect(rankLabel(c('hearts', 14))).toBe('A');
  });

  it('a card is named by colour and number, with no French suit on it', () => {
    setPack(rook);
    render(<PlayingCard card={c('clubs', 14)} onClick={() => {}} />);
    render(<PlayingCard card={BIRD} onClick={() => {}} />);
    const card = screen.getByRole('button', { name: 'Play Green 14' });
    expect(card.textContent).not.toMatch(/[♣♦♥♠]/);
    expect(screen.getByRole('button', { name: 'Play Rook' })).toBeTruthy();
  });
});

describe('the nest and the naming', () => {
  it('the bidder chooses five of fourteen cards to lay away, then a colour by name', () => {
    setPack(rook);
    const s = won();
    if (s.phase.kind !== 'trumpSelection') throw new Error('not discarding');
    const bidder = s.phase.toAct;
    const { unmount } = render(<TrumpPicker state={s} seat={bidder} onCall={() => {}} />);
    const picker = screen.getByRole('group', { name: 'Trump picker' });
    expect(picker.textContent).toContain('Discard 5 more');
    expect(within(picker).getAllByRole('button', { name: /^Discard / })).toHaveLength(14);
    unmount();
    render(<TrumpPicker state={laidAway(s)} seat={bidder} onCall={() => {}} />);
    const naming = screen.getByRole('group', { name: 'Trump picker' });
    expect(naming.textContent).toContain('Name trump');
    for (const colour of ['Red', 'Yellow', 'Green', 'Black']) expect(within(naming).getByRole('button', { name: new RegExp(colour) })).toBeTruthy();
    expect(naming.textContent).not.toMatch(/[♣♦♥♠]/);
  });
});

describe('the nest in the hand', () => {
  it('marks the five cards just picked up, and keeps the marks on those still held after a discard', () => {
    setPack(rook);
    const before = fresh();
    const s = won();
    if (s.phase.kind !== 'trumpSelection') throw new Error('not discarding');
    const bidder = s.phase.toAct;
    const nest = new Set(before.kitty!.map((k) => k.id));
    const marked = (): string[] => [...document.querySelectorAll('.t-taken')].map((e) => e.parentElement!.querySelector('[data-card]')!.getAttribute('data-card')!);
    const { rerender } = render(<TrumpPicker state={s} seat={bidder} onCall={() => {}} />);
    expect(new Set(marked())).toEqual(nest);
    // Lay one of the dealt cards away: the five from the nest are still the ones marked.
    const dealt = s.hands[bidder].find((k) => !nest.has(k.id))!;
    rerender(<TrumpPicker state={applyMove(rook, s, { kind: 'trumpCall', seat: bidder, call: { kind: 'discard', card: dealt } })} seat={bidder} onCall={() => {}} />);
    expect(new Set(marked())).toEqual(nest);
  });
});

describe('the goal bar', () => {
  it('says what the bidder is doing with the nest, to the bidder and to the others', () => {
    setPack(rook);
    const s = won();
    const bidder = s.contract!.declarer;
    const other = ((bidder + 1) % 4) as SeatIndex;
    expect(goalLine(input(s, bidder)).title).toBe('85 by you · lay five cards away');
    expect(goalLine(input(s, other)).title).toBe(`85 by ${NAMES[bidder]} · taking the nest`);
    expect(goalLine(input(laidAway(s), bidder)).title).toBe('85 by you · name trumps');
  });

  it('counts the points toward the bid, and calls the hand the moment it is settled', () => {
    setPack(rook);
    const base = named('spades');
    const bidder = base.contract!.declarer;
    const foe = ((bidder + 1) % 4) as SeatIndex;
    const at = (tricks: readonly CompletedTrick[]): HandState => ({ ...base, completedTricks: tricks });
    const one = goalLine(input(at([trick(bidder, thirty)]), bidder));
    expect(one.title).toBe('85 in black by you · you have 30 of 85');
    expect(one.details).toContain('Their side 0');
    expect(one.moment ?? null).toBeNull();
    expect(goalLine(input(at([trick(bidder, thirty)]), foe)).title).toBe(`85 in black by ${NAMES[bidder]} · they have 30 of 85`);
    // Three such tricks are 90: made. Two to the other side are 60, more than the 35 the bid can spare: set.
    expect(goalLine(input(at([trick(bidder, thirty), trick(bidder, thirty), trick(bidder, thirty)]), bidder)).moment).toEqual({ text: 'Made it', good: true });
    expect(goalLine(input(at([trick(foe, thirty), trick(foe, thirty)]), bidder)).moment).toEqual({ text: 'Set', good: false });
    expect(goalLine(input(at([trick(foe, thirty), trick(foe, thirty)]), foe)).moment).toEqual({ text: 'Set it!', good: true });
    // The side's points are the goal bar's; a seat's own share is not shown until the hand is over.
    expect(seatStat({ ...input(at([trick(bidder, thirty)]), bidder) }, bidder)).toBe('');
  });
});

describe('the hand summary', () => {
  /** Nine tricks: the bidder's side wins `rich` thirty-point tricks, the other side the rest of the points (and the last trick). */
  function summary(rich: number) {
    setPack(rook);
    const base = named('spades');
    const bidder = base.contract!.declarer;
    const foe = ((bidder + 1) % 4) as SeatIndex;
    const tricks = Array.from({ length: 9 }, (_, i) => trick(i < rich ? bidder : foe, i < 3 ? thirty : blank));
    const s: HandState = { ...base, completedTricks: tricks };
    const hand: HandState = { ...s, phase: { kind: 'scoring', result: rook.scoring(s) } };
    if (hand.phase.kind !== 'scoring') throw new Error('unreachable');
    const match = finalizeHand(rook, hand, makeMatch(rook));
    render(<HandSummaryModal gameId="rook" result={hand.phase.result} match={match} playerNames={[...NAMES]} gameOver={false} winnerSeats={null} onContinue={() => {}} />);
    return { hand, bidder };
  }
  it('a made bid: both sides score what they took, the nest with the last trick', () => {
    const { hand, bidder } = summary(3);
    expect(screen.getByText('made')).toBeTruthy();
    // 90 in the bidders' tricks; the 30 the tricks did not hold lay in the nest and went with the last trick.
    expect(screen.getByText('took 90 of the 85 bid')).toBeTruthy();
    expect(screen.getByText('took 30, the nest with the last trick (30 in it)')).toBeTruthy();
    expect(hand.phase.kind === 'scoring' && hand.phase.result.handScores[bidder]).toBe(90);
    expect(handStory({ gameId: 'rook', def: rook, hand, viewerSeat: 0, playerNames: NAMES })).toContain('85');
  });

  it('a set bid: the bidders lose the bid and the others keep their points', () => {
    const { hand, bidder } = summary(2);
    expect(screen.getByText('set')).toBeTruthy();
    expect(screen.getByText('took 60 of the 85 bid')).toBeTruthy();
    expect(hand.phase.kind === 'scoring' && hand.phase.result.handScores[bidder]).toBe(-85);
    expect(hand.phase.kind === 'scoring' && hand.phase.result.handScores[(bidder + 1) % 4]).toBe(60);
  });
});
