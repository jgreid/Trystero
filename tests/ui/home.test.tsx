// The 3.1 redesign's home screen (welcome picker): library traits and filters
// (data/gameFilters.ts: players, partners and bidding read from each GameDef,
// length from the Lab), the filter chips, the Continue card and the per-game
// "Learn" start.

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { GAME_CATALOG, GAME_ORDER } from '../../src/ui/data/gameCatalog.js';
import { gameTraits, passesFilters, traitLine } from '../../src/ui/data/gameFilters.js';
import { WelcomeModal } from '../../src/ui/components/WelcomeModal.js';

const traits = (id: (typeof GAME_ORDER)[number]) => gameTraits(id, GAME_CATALOG[id].def);

describe('gameTraits', () => {
  it('reads players, partners and bidding from the GameDef', () => {
    expect(traits('bridge')).toMatchObject({ players: 4, partners: true, bidding: true });
    expect(traits('spades')).toMatchObject({ partners: true, bidding: true, length: 'long' });
    expect(traits('euchre')).toMatchObject({ partners: true, bidding: false, length: 'quick' });
    expect(traits('hearts')).toMatchObject({ partners: false, bidding: false });
    expect(traits('ohHell')).toMatchObject({ partners: false, bidding: true });
    expect(traits('ninetyNine')).toMatchObject({ players: 3, bidding: true });
    expect(traitLine(traits('euchre'))).toBe('4 players · partners · no bidding · quick');
  });

  it('filters combine with AND', () => {
    const pick = (on: Parameters<typeof passesFilters>[1]) => GAME_ORDER.filter((id) => passesFilters(traits(id), on));
    expect(pick(new Set(['partners', 'bidding']))).toEqual(['spades', 'bridge', 'bridgeImps', 'fiveHundred', 'pitch', 'bidWhist', 'pinochle', 'rook']);
    // Oh Hell, Hearts and Wizard play at three to six and The Muted Horn at three to five, so they answer to both size chips.
    expect(pick(new Set(['three']))).toEqual(GAME_ORDER.filter((id) => ['ohHell', 'hearts', 'wizard', 'ninetyNine', 'blackMaria', 'skat', 'mutedHorn'].includes(id)));
    expect(pick(new Set(['crowd']))).toEqual(GAME_ORDER.filter((id) => ['ohHell', 'hearts', 'wizard', 'mutedHorn'].includes(id)));
    expect(pick(new Set())).toHaveLength(GAME_ORDER.length);
  });
});

describe('the home screen', () => {
  it('filter chips narrow the library, opposite chips exclude each other, Clear resets', () => {
    render(<WelcomeModal onBegin={() => {}} />);
    const games = screen.getByRole('region', { name: 'Games' });
    expect(within(games).getAllByRole('group').length).toBe(GAME_ORDER.length + 1); // + the chip row
    // A tile is type alone: one button (the game), no emblem and no second "Learn" button.
    expect(within(games).getByRole('group', { name: 'Hearts' }).querySelectorAll('button').length).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Partners' }));
    fireEvent.click(screen.getByRole('button', { name: 'No partners' }));
    expect(screen.getByRole('button', { name: 'Partners' }).getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Three players' }));
    expect(within(games).getByRole('group', { name: 'Ninety-Nine' })).toBeTruthy();
    expect(within(games).getByRole('group', { name: 'Hearts' })).toBeTruthy(); // Hearts plays at three too
    expect(within(games).queryByRole('group', { name: 'Spades' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(within(games).getByRole('group', { name: 'Hearts' })).toBeTruthy();
  });

  it('shows Continue for a match in progress', () => {
    const onContinue = vi.fn();
    render(<WelcomeModal onBegin={() => {}} resume={{ title: 'Continue Whist', detail: 'Hand 3 · your score 4', onContinue }} />);
    fireEvent.click(screen.getByRole('button', { name: /Continue Whist/ }));
    expect(onContinue).toHaveBeenCalled();
  });
});

describe('the game grid', () => {
  it("is every game once, in the list's order, with its length, its sentence, and your record once you have one", async () => {
    const { recordMatch } = await import('../../src/ui/data/rivals.js');
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
    const spades = GAME_CATALOG.spades.def;
    const seats = ['human', 'tactician', 'tactician', 'tactician'];
    const names = ['You', 'Katje', 'Vibe', 'Stray'];
    recordMatch({ gameId: 'spades', def: spades, playerNames: names, seats, scores: [500, 300, 500, 300], winners: [0, 2] });
    recordMatch({ gameId: 'spades', def: spades, playerNames: names, seats, scores: [100, 500, 100, 500], winners: [1, 3] });

    render(<WelcomeModal onBegin={() => {}} />);
    const games = screen.getByRole('region', { name: 'Games' });
    const rows = within(games).getAllByRole('group').filter((g) => g.getAttribute('aria-label') !== 'Filter games');
    expect(rows.map((r) => r.getAttribute('aria-label'))).toEqual(GAME_ORDER.map((id) => GAME_CATALOG[id].def.name));

    const row = within(games).getByRole('group', { name: 'Spades' });
    expect(row.textContent).toContain('long');
    expect(row.textContent).toContain('won 1 of 2');
    expect(row.textContent).toContain(GAME_CATALOG.spades.tagline);
    // A game never finished says nothing about a record.
    const hearts = within(games).getByRole('group', { name: 'Hearts' });
    expect(hearts.textContent).not.toContain(' of ');

    // The game's row is the way in: its intro opens.
    fireEvent.click(within(hearts).getByRole('button'));
    expect((await screen.findByRole('dialog', { name: /intro$/ })).getAttribute('aria-label')).toMatch(/Hearts/);
    vi.unstubAllGlobals();
  });
});
