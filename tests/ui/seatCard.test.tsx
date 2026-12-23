// Seat cards (3.1 redesign step 4): seatCardFacts reads only public facts about a seat
// (who, partner, roles, calls or bid, cards played, suits shown out of) and a
// secret bid stays secret; the table opens the card from a seat's name.

import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { dealHand, makeMatch } from '../../src/core/engine.js';
import { bridge, spades, cutthroatWhist } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { seatCardFacts, type SeatCardInput } from '../../src/ui/data/seatCard.js';
import { SeatCardModal } from '../../src/ui/components/SeatCardModal.js';
import type { Card, CompletedTrick, GameDef, HandState, SeatIndex, StandardSuit } from '../../src/core/types.js';

const c = (s: StandardSuit, r: number): Card => ({ suit: s, rank: r, id: `${s}-${r}` });
const NAMES = ['You', 'Ann', 'Bo', 'Cy'] as const;

function input(def: GameDef, hand: HandState, seat: SeatIndex, extra: Partial<SeatCardInput> = {}): SeatCardInput {
  return {
    def,
    hand,
    seat,
    viewerSeat: 0,
    playerNames: NAMES,
    seats: ['human', 'tactician', 'tactician', 'tactician'],
    scores: [0, 12, 0, 0],
    tricksWon: [0, 1, 0, 0],
    ...extra,
  };
}

function playing(def: GameDef, tricks: readonly CompletedTrick[], extra: Partial<HandState> = {}): HandState {
  const dealt = dealHand(def, makeMatch(def), mulberry32(5));
  return {
    ...dealt,
    completedTricks: tricks,
    phase: { kind: 'playing', currentPlayer: 2, trick: { leadSuit: 'clubs', plays: [{ seat: 1, card: c('clubs', 4) }] }, tricksPlayed: tricks.length },
    ...extra,
  } as HandState;
}

const heartsTrick: CompletedTrick = {
  leadSuit: 'hearts',
  trumpSuit: null,
  winner: 1,
  plays: [
    { seat: 0, card: c('hearts', 9) },
    { seat: 1, card: c('hearts', 13) },
    { seat: 2, card: c('spades', 3) },
    { seat: 3, card: c('hearts', 2) },
  ],
};

describe('seatCardFacts', () => {
  it('lists the cards a seat has played, the current trick included, and the suits it showed out of', () => {
    const hand = playing(cutthroatWhist, [heartsTrick]);
    const ann = seatCardFacts(input(cutthroatWhist, hand, 1));
    expect(ann.played.map((x) => x.id)).toEqual(['hearts-13', 'clubs-4']);
    expect(ann.showedOut).toEqual([]);
    expect(ann.who).toBe('Standard bot'); // the level, not the engine's name (4.7)
    expect(ann.style).toBeTruthy();
    expect(ann.score).toBe(12);
    const bo = seatCardFacts(input(cutthroatWhist, hand, 2));
    expect(bo.showedOut).toEqual(['hearts']);
  });

  it('names the partner in a partnership game, and the viewer as "You"', () => {
    const hand = playing(spades, []);
    expect(seatCardFacts(input(spades, hand, 2)).partner).toBe('You');
    expect(seatCardFacts(input(spades, hand, 1)).partner).toBe('Cy');
    expect(seatCardFacts(input(cutthroatWhist, playing(cutthroatWhist, []), 1)).partner).toBeUndefined();
  });

  it('shows a bid, and keeps a secret one secret', () => {
    const hand = playing(spades, [], { bids: [3, 0, null, null] } as Partial<HandState>);
    expect(seatCardFacts(input(spades, hand, 0)).bid).toBe('Bid: 3');
    expect(seatCardFacts(input(spades, hand, 1)).bid).toBe('Bid: nil');
    expect(seatCardFacts(input(spades, hand, 2)).bid).toBeUndefined();
    expect(seatCardFacts(input(spades, hand, 0, { bidHidden: true })).bid).toBe('Bid hidden');
  });

  it("lists a seat's own calls from the auction", () => {
    const dealt = dealHand(bridge, makeMatch(bridge), mulberry32(5));
    const hand = {
      ...dealt,
      phase: {
        kind: 'auction',
        toCall: 3,
        calls: [
          { seat: 0, call: { kind: 'bid', level: 1, strain: 'hearts' } },
          { seat: 1, call: { kind: 'pass' } },
          { seat: 2, call: { kind: 'bid', level: 2, strain: 'notrump' } },
        ],
        standingBid: null,
        doubling: 'none',
        consecutivePasses: 0,
      },
    } as unknown as HandState;
    expect(seatCardFacts(input(bridge, hand, 0)).calls.map((x) => x.text)).toEqual(['1♥']);
    expect(seatCardFacts(input(bridge, hand, 2)).calls.map((x) => x.text)).toEqual(['2NT']);
    expect(seatCardFacts(input(bridge, hand, 1)).calls.map((x) => x.text)).toEqual(['Pass']);
  });
});

describe('SeatCardModal', () => {
  it("shows the bot's record against you when there is one (3.1 redesign rivals)", () => {
    const facts = seatCardFacts(input(cutthroatWhist, playing(cutthroatWhist, []), 1, { record: '3 wins, 2 losses' }));
    expect(facts.record).toBe('3 wins, 2 losses');
    render(<SeatCardModal facts={facts} onClose={() => {}} />);
    expect(screen.getByRole('region', { name: 'Head to head at this game' }).textContent).toContain('3 wins, 2 losses');
    expect(seatCardFacts(input(cutthroatWhist, playing(cutthroatWhist, []), 1, { record: null })).record).toBeUndefined();
  });

  it('shows the facts and offers the bid card when there is one', () => {
    const facts = seatCardFacts(input(cutthroatWhist, playing(cutthroatWhist, [heartsTrick]), 2));
    let opened = false;
    render(<SeatCardModal facts={facts} aids onClose={() => {}} onBidCard={() => { opened = true; }} />);
    const dialog = screen.getByRole('dialog', { name: 'Bo’s seat' });
    expect(dialog.textContent).toContain('Out of');
    expect(screen.getByRole('group', { name: 'Cards Bo has played this hand' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Bid card' }));
    expect(opened).toBe(true);
  });

  it('without the Beginner aids it tracks no cards: no list of cards played, no suits shown out of', () => {
    const facts = seatCardFacts(input(cutthroatWhist, playing(cutthroatWhist, [heartsTrick]), 2));
    render(<SeatCardModal facts={facts} onClose={() => {}} />);
    const dialog = screen.getByRole('dialog', { name: 'Bo’s seat' });
    expect(dialog.textContent).not.toContain('Out of');
    expect(dialog.textContent).not.toMatch(/Played/);
    expect(screen.queryByRole('group', { name: 'Cards Bo has played this hand' })).toBeNull();
    expect(dialog.textContent).toMatch(/tricks? taken/);
  });
});

// Claude-powered regulars (5.1): what a regular remembers is shown on its card
// and is the player's to forget; the Claude seat's card says what plays it.
describe('the notebook and the Claude seat on a seat card', () => {
  const KEY = 'trystero:regulars:v1';
  const remember = (name: string, notes: string[]) => localStorage.setItem(KEY, JSON.stringify({ regulars: { [name]: { notes, soon: 'Back so soon?', later: 'Look who it is.', last: '2026-12-22' } } }));
  const hand = () => playing(spades, []);

  it('shows nothing extra for a regular with no notes', () => {
    localStorage.removeItem(KEY);
    render(<SeatCardModal facts={seatCardFacts(input(spades, hand(), 1))} onClose={() => undefined} />);
    expect(screen.queryByText(/remembers about you/)).toBeNull();
  });

  it('lists the notes, forgets one, then everything', () => {
    remember('Ann', ['You hold the queen back.', 'You are one ahead of me.']);
    render(<SeatCardModal facts={seatCardFacts(input(spades, hand(), 1))} onClose={() => undefined} />);
    expect(screen.getByText('What Ann remembers about you')).toBeTruthy();
    expect(screen.getByText('Kept in this browser only.', { exact: false })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Forget: You hold the queen back.' }));
    expect(screen.queryByText('You hold the queen back.')).toBeNull();
    expect(screen.getByText('You are one ahead of me.')).toBeTruthy();
    expect(JSON.parse(localStorage.getItem(KEY)!).regulars.Ann.notes).toEqual(['You are one ahead of me.']);
    fireEvent.click(screen.getByRole('button', { name: 'Forget everything' }));
    expect(screen.queryByText(/remembers about you/)).toBeNull();
    expect(JSON.parse(localStorage.getItem(KEY)!).regulars.Ann).toBeUndefined();
  });

  it('never shows a notebook on the player\'s own card', () => {
    remember('You', ['Not a regular.']);
    render(<SeatCardModal facts={seatCardFacts(input(spades, hand(), 0))} onClose={() => undefined} />);
    expect(screen.queryByText(/remembers about you/)).toBeNull();
  });

  it('says plainly that Claude plays the Claude seat', () => {
    const facts = seatCardFacts(input(spades, hand(), 1, { playerNames: ['You', 'Claude', 'Bo', 'Cy'] }));
    expect(facts.who).toBe('Claude, an AI model');
    expect(facts.style).toMatch(/Anthropic’s AI model, chooses the cards this seat plays/);
    expect(seatCardFacts(input(spades, hand(), 2, { playerNames: ['You', 'Claude', 'Bo', 'Cy'] })).who).not.toMatch(/Claude/);
  });
});
