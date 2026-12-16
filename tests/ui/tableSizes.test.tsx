// Tables of three to six in the app (4.0): where each chair is drawn around
// the viewer, the "How many?" choice on a game's intro and what Begin reports,
// the settings that remember a size (and forget it for a guided hand), the
// friends' seat chooser at six chairs, names at a six-chair remote table, and
// the whole-hand recap for six hands. The engine's side is tests/tableSizes.test.ts.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { SeatIndex, SeatTuple } from '../../src/core/types.js';
import type { SeatNames, SeatPresence } from '../../src/wire/types.js';
import { dealHand, makeMatch } from '../../src/core/engine.js';
import { hearts, ohHell, wizard } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { SeatChooser } from '../../src/ui/components/SeatChooser.js';
import { WelcomeModal } from '../../src/ui/components/WelcomeModal.js';
import { recapHands } from '../../src/ui/data/handRecap.js';
import { DEFAULT_SETTINGS, sizedDef, withTableSize } from '../../src/ui/data/persistence.js';
import { remoteSeatNames, remoteSeatStrategies } from '../../src/ui/data/remoteView.js';
import { seatPositionOf, seatsAround } from '../../src/ui/data/seatPosition.js';

const S = (n: number) => n as SeatIndex;

describe('where a chair is drawn', () => {
  it('play passes to the left: west, the far side in order, then east', () => {
    expect([1, 2].map((s) => seatPositionOf(S(s), S(0), 3))).toEqual(['west', 'east']);
    expect([1, 2, 3, 4].map((s) => seatPositionOf(S(s), S(0), 5))).toEqual(['west', 'northwest', 'northeast', 'east']);
    expect([1, 2, 3, 4, 5].map((s) => seatPositionOf(S(s), S(0), 6))).toEqual(['west', 'northwest', 'north', 'northeast', 'east']);
    // From another chair the table turns with the viewer.
    expect(seatPositionOf(S(4), S(4), 6)).toBe('south');
    expect(seatPositionOf(S(5), S(4), 6)).toBe('west');
    expect(seatPositionOf(S(3), S(4), 6)).toBe('east');
  });

  it('seatsAround names the two beside the viewer and the far side', () => {
    expect(seatsAround(S(0), 3)).toEqual({ west: 1, east: 2, far: [] });
    expect(seatsAround(S(0), 4)).toEqual({ west: 1, east: 3, far: [2] });
    expect(seatsAround(S(2), 5)).toEqual({ west: 3, east: 1, far: [4, 0] });
    expect(seatsAround(S(0), 6)).toEqual({ west: 1, east: 5, far: [2, 3, 4] });
  });
});

describe('intro: how many players', () => {
  it('Oh Hell offers three to six; the length line follows the size; Begin reports it', async () => {
    const onBegin = vi.fn();
    render(<WelcomeModal initialGameId="ohHell" currentGameId="whist" onBegin={onBegin} />);
    await screen.findByRole('dialog', { name: /intro$/ });
    const group = screen.getByRole('group', { name: 'Players' });
    expect(within(group).getAllByRole('button').map((b) => b.textContent)).toEqual(['3', '4', '5', '6']);
    expect(within(group).getByRole('button', { name: '4 players' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(within(group).getByRole('button', { name: '6 players' }));
    expect(screen.getByText('19 hands: 8 cards each, down to 1, and back up to 8')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^(begin|switch to oh hell)$/i }));
    expect(onBegin).toHaveBeenCalledWith('ohHell', undefined, 6); // no length chosen: the full game for six
  });

  it('opens on the size last played, and a game of one size has no chooser', async () => {
    const { unmount } = render(<WelcomeModal initialGameId="hearts" currentGameId="whist" onBegin={() => {}} tableSize={{ hearts: 5 }} />);
    await screen.findByRole('dialog', { name: /intro$/ });
    expect(screen.getByRole('button', { name: '5 players' }).getAttribute('aria-pressed')).toBe('true');
    unmount();
    render(<WelcomeModal initialGameId="spades" currentGameId="whist" onBegin={() => {}} />);
    await screen.findByRole('dialog', { name: /intro$/ });
    expect(screen.queryByRole('group', { name: 'Players' })).toBeNull();
  });
});

describe('settings: the table size', () => {
  it('remembers a size per game, forgets the usual one, and drops a length chosen for another size', () => {
    const six = withTableSize({ ...DEFAULT_SETTINGS, targetScore: 10 }, 'wizard', 6);
    expect(six.tableSize).toEqual({ wizard: 6 });
    expect(six.targetScore).toBeUndefined();
    expect(sizedDef(six, 'wizard').seatCount).toBe(6);
    expect(sizedDef(six, 'hearts')).toBe(hearts);
    expect(withTableSize(six, 'wizard', 4).tableSize).toBeUndefined();
    // A size the game does not offer is not kept.
    expect(withTableSize(DEFAULT_SETTINGS, 'spades', 6).tableSize).toBeUndefined();
  });

  it('a guided hand is dealt for the usual table whatever size is remembered', () => {
    const six = withTableSize(DEFAULT_SETTINGS, 'wizard', 6);
    expect(sizedDef({ ...six, guide: { game: 'wizard', left: 1 } }, 'wizard')).toBe(wizard);
  });
});

describe('a friends table of six', () => {
  it('the seat chooser offers each of the five other chairs', () => {
    const onSit = vi.fn();
    const def = ohHell.forSeats!(6);
    const presence = ['connected', 'bot', 'empty', 'connected', 'empty', 'bot'] as unknown as SeatTuple<SeatPresence>;
    render(
      <SeatChooser def={def} seat={0} presence={presence} seatNames={['Ada', null, null, 'Ben', null, null] as unknown as SeatNames} botNames={['B0', 'B1', 'B2', 'B3', 'B4', 'B5']} seating={{ full: false, fill: true }} onSit={onSit} onStart={vi.fn()} />,
    );
    const chairs = within(screen.getByRole('group', { name: 'Seats' })).getAllByRole('button');
    expect(chairs).toHaveLength(5);
    fireEvent.click(screen.getAllByRole('button', { name: 'Sit here' })[1]!);
    expect(onSit).toHaveBeenCalledTimes(1);
    expect([2, 4]).toContain(onSit.mock.calls[0]![0]);
    expect(screen.getByRole('button', { name: 'Deal now, with bots in the 2 open chairs' })).toBeTruthy();
  });

  it('every chair has a name and the viewer is the human, at chair five too', () => {
    const presence = ['connected', 'bot', 'connected', 'bot', 'bot', 'connected'] as unknown as SeatTuple<SeatPresence>;
    const names: readonly string[] = remoteSeatNames(S(5), ['Ada', null, 'Cy', null, null, 'Me'] as unknown as SeatNames, presence, 'room-1');
    expect(names).toHaveLength(6);
    expect(names[5]).toBe('You');
    expect(names.every((n) => n.length > 0)).toBe(true);
    expect(new Set(names).size).toBe(6);
    expect((remoteSeatStrategies(S(5), 6) as readonly string[])[5]).toBe('human');
  });
});

describe('the whole-hand recap', () => {
  it('gives back every hand of a six-seat deal', () => {
    const def = hearts.forSeats!(6);
    const hand = dealHand(def, makeMatch(def), mulberry32(7));
    const hands = recapHands(hand) as unknown as readonly (readonly unknown[])[];
    expect(hands).toHaveLength(6);
    expect(hands.every((h) => h.length === 8)).toBe(true);
  });
});
