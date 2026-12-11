// The pack map and its neighbours (the data deep dive, 2026-12-10): where the
// viewer knows each card of the deck to be (`packMap`), the suits a seat has
// shown out of (`knownVoids`), the goal bar's tug bar, and the one wording of
// a seat's bid. The map must read public cards only: the tests hand it a
// local `HandState` that holds every hand and check the hidden ones stay
// "unseen".

import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { knownVoids, packMap } from '../../src/ui/data/packMap.js';
import PackMap from '../../src/ui/components/PackMap.js';
import { GoalBar } from '../../src/ui/components/GoalBar.js';
import { BidBadge } from '../../src/ui/components/BidBadge.js';
import { dealHand, makeMatch } from '../../src/core/engine.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { GAMES } from '../../src/games/index.js';
import type { GameId } from '../../src/ui/data/gameCatalog.js';
import type { Card, HandState, SeatIndex } from '../../src/core/types.js';

/** A dealt hand moved into card play, seat 0 to lead, with `patch` on top. */
function playing(gameId: GameId, patch: Partial<HandState> = {}): HandState {
  const def = GAMES[gameId];
  const dealt = dealHand(def, makeMatch(def), mulberry32(7));
  return { ...dealt, phase: { kind: 'playing', trick: { leadSuit: null, plays: [] }, currentPlayer: 0, tricksPlayed: 0 }, ...patch } as HandState;
}

/** Move `card` out of `seat`'s hand into a completed trick it led (the others' cards are not needed here). */
function afterPlay(hand: HandState, seat: SeatIndex, card: Card, leadSuit: Card['suit'] = card.suit): HandState {
  const hands = hand.hands.map((h, s) => (s === seat ? h.filter((c) => c.id !== card.id) : h)) as unknown as HandState['hands'];
  const trick = { plays: [{ seat, card }], leadSuit, trumpSuit: hand.trump.suit, winner: seat };
  return { ...hand, hands, completedTricks: [...hand.completedTricks, trick] } as HandState;
}

const count = (rows: NonNullable<ReturnType<typeof packMap>>, k: 'mine' | 'shown' | 'played' | 'unseen') =>
  rows.reduce((n, r) => n + r.cells.reduce((m, c) => m + c[k], 0), 0);

describe('packMap', () => {
  it('is null before card play', () => {
    const def = GAMES.bridge;
    expect(packMap(def, dealHand(def, makeMatch(def), mulberry32(7)), 0)).toBeNull();
  });

  it('a fresh Bridge hand: thirteen cards are mine and thirty-nine unseen, though the state holds every hand', () => {
    const rows = packMap(GAMES.bridge, playing('bridge'), 0)!;
    expect(rows.map((r) => r.suit)).toEqual(['spades', 'hearts', 'diamonds', 'clubs']);
    expect(rows.every((r) => r.cells.length === 13 && r.cells[0]!.label === 'A' && r.cells[12]!.label === '2')).toBe(true);
    expect(count(rows, 'mine')).toBe(13);
    expect(count(rows, 'unseen')).toBe(39);
    expect(count(rows, 'shown') + count(rows, 'played')).toBe(0);
  });

  it('the dummy is face up, and a played card is played wherever it came from', () => {
    const base = playing('bridge', { exposedSeat: 2 });
    const theirs = base.hands[1][0]!;
    const rows = packMap(GAMES.bridge, afterPlay(base, 1, theirs), 0)!;
    expect(count(rows, 'shown')).toBe(13);
    expect(count(rows, 'played')).toBe(1);
    expect(count(rows, 'unseen')).toBe(25);
    const cell = rows.find((r) => r.suit === theirs.suit)!.cells.find((c) => c.rank === theirs.rank)!;
    expect(cell).toMatchObject({ played: 1, unseen: 0 });
    // The viewer's own dummy is the viewer's hand in another seat: not shown twice.
    expect(count(packMap(GAMES.bridge, base, 2)!, 'shown')).toBe(0);
  });

  it('each row counts its unseen cards', () => {
    const rows = packMap(GAMES.spades, playing('spades'), 0)!;
    for (const r of rows) expect(r.unseen).toBe(r.cells.filter((c) => c.unseen > 0).length);
    expect(rows.reduce((n, r) => n + r.unseen, 0)).toBe(39);
  });

  it('Pinochle: two copies a card, the ten next to the ace', () => {
    const rows = packMap(GAMES.pinochle, playing('pinochle'), 0, true)!;
    expect(rows[0]!.cells.map((c) => c.label)).toEqual(['A', '10', 'K', 'Q', 'J', '9']);
    expect(rows.every((r) => r.cells.every((c) => c.mine + c.shown + c.played + c.unseen === 2))).toBe(true);
  });

  it('Euchre maps its own 24 cards', () => {
    const rows = packMap(GAMES.euchre, playing('euchre'), 0)!;
    expect(rows.map((r) => r.cells.length)).toEqual([6, 6, 6, 6]);
  });

  it('a hand that deals less than half the pack has no map', () => {
    const base = playing('ohHell');
    const short = { ...base, hands: base.hands.map((h) => h.slice(0, 1)) } as unknown as HandState;
    expect(packMap(GAMES.ohHell, short, 0)).toBeNull();
  });

  it('draws a cell a card, marked by where it is', () => {
    const { container } = render(<PackMap def={GAMES.bridge} state={playing('bridge', { exposedSeat: 2 })} viewerSeat={0} />);
    expect(screen.getByRole('region', { name: /the pack/i })).toBeTruthy();
    expect(container.querySelectorAll('td[data-where="mine"]')).toHaveLength(13);
    expect(container.querySelectorAll('td[data-where="shown"]')).toHaveLength(13);
    expect(container.querySelectorAll('td[data-where="unseen"]')).toHaveLength(26);
    expect(screen.getByText(/boxed face up/)).toBeTruthy();
  });
});

describe('knownVoids', () => {
  it('a seat that did not follow has none of the suit led; a face-up hand is left out', () => {
    const base = playing('bridge');
    expect(knownVoids(GAMES.bridge, base).every((v) => v.length === 0)).toBe(true);
    const off = base.hands[1].find((c) => c.suit !== 'spades')!;
    const shown = afterPlay(base, 1, off, 'spades');
    expect(knownVoids(GAMES.bridge, shown)[1]).toEqual(['spades']);
    expect(knownVoids(GAMES.bridge, { ...shown, exposedSeat: 1 } as HandState)[1]).toEqual([]);
  });
});

describe('the tug bar', () => {
  const line = { title: '2♠ by West · set it with 6', details: [], progress: { have: 2, need: 6 }, turn: 'Your turn', yourTurn: true, moment: null };
  it('two sides: one cell a trick, and the label gives what each side needs', () => {
    render(<GoalBar line={line} trick="trick 6 / 13" won={[false, true, true, false, false]} tricks={13} sides />);
    const tug = screen.getByRole('img', { name: 'Your side 2 of the 6 it needs; the other side 3 of the 8 it needs' });
    expect(tug.querySelectorAll('span[aria-hidden] > span')).toHaveLength(13);
  });
  it('no sides (every player for themselves): the pips stay', () => {
    render(<GoalBar line={line} trick={null} won={[false, true]} tricks={13} />);
    expect(screen.getByRole('img', { name: '2 of 6 tricks' })).toBeTruthy();
  });
});

describe('BidBadge', () => {
  it('reads the same at a side seat as at the top', () => {
    const { container: wide } = render(<BidBadge bid={3} tricks={2} />);
    const { container: side } = render(<BidBadge bid={3} tricks={2} variant="compact" />);
    expect(wide.textContent).toBe('Bid: 3·2 taken');
    expect(side.textContent).toBe(wide.textContent);
  });
});
