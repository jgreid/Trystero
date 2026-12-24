// The 3.1 redesign's home screen (welcome picker): library traits and filters
// (data/gameFilters.ts: players, partners and bidding read from each GameDef,
// length from the Lab), the filter chips, the Continue card and the per-game
// "Learn" start.

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { BACK_ROOM, FRONT_PAGE, GAME_CATALOG, GAME_ORDER, openingVariant } from '../../src/ui/data/gameCatalog.js';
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
    // Oh Hell, Hearts, Wizard and Under the Rose play at three to six and The Muted Horn at three to five, so they answer to both size chips.
    expect(pick(new Set(['three']))).toEqual(GAME_ORDER.filter((id) => ['ohHell', 'hearts', 'wizard', 'ninetyNine', 'blackMaria', 'skat', 'mutedHorn', 'underTheRose'].includes(id)));
    expect(pick(new Set(['crowd']))).toEqual(GAME_ORDER.filter((id) => ['ohHell', 'hearts', 'wizard', 'mutedHorn', 'underTheRose'].includes(id)));
    expect(pick(new Set())).toHaveLength(GAME_ORDER.length);
  });
});

describe('the home screen', () => {
  it('filter chips narrow the library, opposite chips exclude each other, Clear resets', () => {
    render(<WelcomeModal onBegin={() => {}} />);
    const games = screen.getByRole('region', { name: 'Games' });
    expect(within(games).getAllByRole('group').length).toBe(FRONT_PAGE.length + 1); // + the chip row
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

  it('the front page holds nine games; the rest are behind one door, and a filter searches them all', () => {
    // The nine played most at this table, in that order (5.2).
    expect(FRONT_PAGE).toEqual(['hearts', 'bridge', 'mutedHorn', 'underTheRose', 'wizard', 'pinochle', 'spades', 'euchre', 'sloppySeconds']);
    // Every game is on the front page, in the back room, or a choice inside another game: none is lost.
    expect([...FRONT_PAGE, ...BACK_ROOM, 'bridgeImps'].sort()).toEqual([...GAME_ORDER].sort());
    render(<WelcomeModal onBegin={() => {}} />);
    const games = screen.getByRole('region', { name: 'Games' });
    expect(within(games).queryByRole('group', { name: 'Rook' })).toBeNull();
    // Oh Hell, Whist, Five Hundred and Skat went behind the door when the front page became nine.
    for (const name of ['Oh Hell', 'Whist', 'Five Hundred', 'Skat']) expect(within(games).queryByRole('group', { name })).toBeNull();
    const door = within(games).getByRole('button', { name: /^The back room · 14 more games/ });
    expect(door.getAttribute('aria-expanded')).toBe('false');
    // A filter looks through the back room too, and the door stands down while it does.
    fireEvent.click(screen.getByRole('button', { name: 'Three players' }));
    expect(within(games).getByRole('group', { name: 'Ninety-Nine' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(within(games).queryByRole('group', { name: 'Ninety-Nine' })).toBeNull();
    fireEvent.click(within(games).getByRole('button', { name: /^The back room/ }));
    expect(within(games).getByRole('group', { name: 'Rook' })).toBeTruthy();
    expect(within(games).getAllByRole('group').length).toBe(FRONT_PAGE.length + BACK_ROOM.length + 1);
    // Duplicate Bridge is not a tile: it is a choice on Bridge's own page.
    expect(within(games).queryByRole('group', { name: /Duplicate/ })).toBeNull();
  });

  it('Bridge offers its two ways of scoring on one page, and opens against a field', async () => {
    const onBegin = vi.fn();
    render(<WelcomeModal onBegin={onBegin} />);
    fireEvent.click(within(screen.getByRole('group', { name: 'Bridge' })).getByRole('button'));
    await screen.findByRole('dialog', { name: /Duplicate Bridge \(IMPs\) — intro$/ });
    const scoring = screen.getByRole('group', { name: 'Scoring' });
    expect(within(scoring).getByRole('button', { name: 'Against a field (IMPs)' }).getAttribute('aria-pressed')).toBe('true');
    // Total points is one choice away, and the choice made is the game begun.
    fireEvent.click(within(scoring).getByRole('button', { name: 'Total points' }));
    await screen.findByRole('dialog', { name: /Bridge — intro$/ });
    fireEvent.click(screen.getByRole('button', { name: /^Begin$/ }));
    expect(onBegin.mock.calls[0]![0]).toBe('bridge');
  });

  it('Bridge opens on the scoring last used: the game at the table, else the only one with a finished match', async () => {
    const none = () => false;
    expect(openingVariant('bridge', undefined, none)).toBe('bridgeImps');
    expect(openingVariant('bridge', 'whist', none)).toBe('bridgeImps');
    expect(openingVariant('bridge', 'bridge', none)).toBe('bridge');
    expect(openingVariant('bridge', 'bridgeImps', (g) => g === 'bridge')).toBe('bridgeImps');
    expect(openingVariant('bridge', 'hearts', (g) => g === 'bridge')).toBe('bridge');
    expect(openingVariant('bridge', 'hearts', () => true)).toBe('bridgeImps');
    // A game with one way of scoring opens as itself.
    expect(openingVariant('hearts', 'bridge', none)).toBe('hearts');
    // At the screen: a table that is playing total points opens Bridge on total points.
    render(<WelcomeModal onBegin={() => {}} currentGameId="bridge" />);
    fireEvent.click(within(screen.getByRole('group', { name: 'Bridge' })).getByRole('button'));
    await screen.findByRole('dialog', { name: /Bridge — intro$/ });
    expect(within(screen.getByRole('group', { name: 'Scoring' })).getByRole('button', { name: 'Total points' }).getAttribute('aria-pressed')).toBe('true');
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
    expect(rows.map((r) => r.getAttribute('aria-label'))).toEqual(FRONT_PAGE.map((id) => GAME_CATALOG[id].def.name));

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
