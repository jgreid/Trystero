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
    expect(pick(new Set(['partners', 'bidding']))).toEqual(['spades', 'bridge', 'bridgeImps', 'fiveHundred', 'pitch', 'bidWhist', 'pinochle']);
    expect(pick(new Set(['three']))).toEqual(['ninetyNine', 'blackMaria']);
    expect(pick(new Set())).toHaveLength(GAME_ORDER.length);
  });
});

describe('the home screen', () => {
  it('filter chips narrow the library, opposite chips exclude each other, Clear resets', () => {
    render(<WelcomeModal onBegin={() => {}} />);
    const games = screen.getByRole('region', { name: 'Games' });
    expect(within(games).getAllByRole('group').length).toBe(GAME_ORDER.length + 1); // + the chip row
    expect(games.querySelectorAll('.t-emblem').length).toBe(GAME_ORDER.length); // every game has its card
    fireEvent.click(screen.getByRole('button', { name: 'Partners' }));
    fireEvent.click(screen.getByRole('button', { name: 'No partners' }));
    expect(screen.getByRole('button', { name: 'Partners' }).getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Three players' }));
    expect(within(games).getByRole('group', { name: 'Ninety-Nine' })).toBeTruthy();
    expect(within(games).queryByRole('group', { name: 'Hearts' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(within(games).getByRole('group', { name: 'Hearts' })).toBeTruthy();
  });

  it('shows Continue for a match in progress and Learn starts a game in Learn mode', () => {
    const onContinue = vi.fn();
    const onLearn = vi.fn();
    render(<WelcomeModal onBegin={() => {}} onLearn={onLearn} resume={{ title: 'Continue Whist', detail: 'Hand 3 · your score 4', onContinue }} />);
    fireEvent.click(screen.getByRole('button', { name: /Continue Whist/ }));
    expect(onContinue).toHaveBeenCalled();
    const hearts = screen.getByRole('group', { name: 'Hearts' });
    fireEvent.click(within(hearts).getByRole('button', { name: 'Learn mode' }));
    expect(onLearn).toHaveBeenCalledWith('hearts');
  });
});
