// The seat chooser of a friends' table before the deal (components/SeatChooser.tsx):
// in a partnership game an opponent's chair offers "partner with" and sends
// the chair OPPOSITE that player, a partner's chair offers nothing; in a
// game without sides a chair sends itself; a three-player table shows two
// other chairs; and the deal button reads by whether the table is full.

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { SeatChooser } from '../../src/ui/components/SeatChooser.js';
import { hearts, ninetyNine, whist } from '../../src/games/index.js';

const BOTS = ['B0', 'B1', 'B2', 'B3'];

describe('SeatChooser', () => {
  it('partnership game: "partner with" takes the chair opposite that player; the partner has no button', () => {
    const onSit = vi.fn();
    const onStart = vi.fn();
    render(
      <SeatChooser def={whist} seat={3} presence={['connected', 'bot', 'bot', 'connected']} seatNames={['Ada', null, null, 'Ben']} botNames={BOTS} seating={{ full: true, fill: true }} onSit={onSit} onStart={onStart} />,
    );
    // Ben sits at 3: his partner is the bot at 1, Ada (0) and the bot at 2 are opponents.
    expect(screen.queryByRole('button', { name: 'Partner with B1' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Partner with Ada' }));
    expect(onSit).toHaveBeenLastCalledWith(2);
    fireEvent.click(screen.getByRole('button', { name: 'Partner with B2' }));
    expect(onSit).toHaveBeenLastCalledWith(0);
    fireEvent.click(screen.getByRole('button', { name: /deal the cards/i }));
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('a game without sides: a chair sends itself, and an open table offers to deal with bots', () => {
    const onSit = vi.fn();
    render(
      <SeatChooser def={hearts} seat={0} presence={['connected', 'empty', 'connected', 'empty']} seatNames={['Ada', null, 'Ben', null]} botNames={BOTS} seating={{ full: false, fill: true }} onSit={onSit} onStart={vi.fn()} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Swap with Ben' }));
    expect(onSit).toHaveBeenLastCalledWith(2);
    expect(screen.getAllByRole('button', { name: 'Sit here' })).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Deal now, with bots in the 2 open chairs' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /deal the cards/i })).toBeNull();
  });

  it('a three-player table shows the two other chairs, and no deal button while one is open at a host that cannot fill', () => {
    render(
      <SeatChooser def={ninetyNine} seat={1} presence={['connected', 'connected', 'empty', 'empty']} seatNames={['Ada', 'Ben', null, null]} botNames={BOTS} seating={{ full: false, fill: false }} onSit={vi.fn()} onStart={vi.fn()} />,
    );
    expect(screen.getByRole('group', { name: 'Seats' }).querySelectorAll('button')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /deal/i })).toBeNull();
  });
});
