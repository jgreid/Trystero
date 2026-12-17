// The Muted Horn's intro for a table that has got somewhere (the play-test
// review, 2026-12-17: Jeff chose "show the circuits on the intro"): "From?"
// lists the seven circuits by name with the lots cleared in each, a circuit
// not reached is named but shut, a circuit starts where the table stands in
// it with its first lot one tap away, Begin reports the lot, and a table
// that has cleared all 49 reads seven of seven in the last circuit. A table
// with no place yet is shown no list.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { WelcomeModal } from '../../src/ui/components/WelcomeModal.js';

const intro = async (stages?: { at: number; reached: number }, onBegin = vi.fn()) => {
  render(<WelcomeModal initialGameId="mutedHorn" currentGameId="whist" onBegin={onBegin} {...(stages ? { stages: { mutedHorn: stages } } : {})} />);
  await screen.findByRole('dialog', { name: /intro$/ });
  return onBegin;
};

describe('intro: The Muted Horn’s circuits', () => {
  it('names every circuit with what is cleared, and shuts the ones not reached', async () => {
    await intro({ at: 17, reached: 20 });
    const group = screen.getByRole('group', { name: 'Start from' });
    const circuits = within(group).getAllByRole('button', { name: /^Circuit \d,/ });
    expect(circuits.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Circuit 1, First round: 7 of 7 cleared',
      'Circuit 2, Postmarks: 7 of 7 cleared',
      'Circuit 3, Lying low: 5 of 7 cleared',
      'Circuit 4, Hand delivery: not reached yet',
      'Circuit 5, Muted: not reached yet',
      'Circuit 6, The tail: not reached yet',
      'Circuit 7, Lot 49: not reached yet',
    ]);
    expect(circuits.map((b) => (b as HTMLButtonElement).disabled)).toEqual([false, false, false, true, true, true, true]);
    // The table stands at lot 17, in the third circuit.
    expect(circuits[2]!.getAttribute('aria-pressed')).toBe('true');
    expect(within(group).getByText(/^Starts at Lot 17: /)).toBeTruthy();
  });

  it('starts a circuit where the table stands in it, or at its first lot, and Begin reports the lot', async () => {
    const onBegin = await intro({ at: 17, reached: 20 });
    const group = screen.getByRole('group', { name: 'Start from' });
    // The circuit's first lot is one tap away, and back again.
    fireEvent.click(within(group).getByRole('button', { name: /or from Lot 15/ }));
    expect(within(group).getByText(/^Starts at Lot 15: /)).toBeTruthy();
    fireEvent.click(within(group).getByRole('button', { name: /or carry on at Lot 17/ }));
    expect(within(group).getByText(/^Starts at Lot 17: /)).toBeTruthy();
    // A circuit already cleared is played again from its first lot, with nothing else on offer.
    fireEvent.click(within(group).getByRole('button', { name: /^Circuit 2,/ }));
    expect(within(group).getByText(/^Starts at Lot 8: /)).toBeTruthy();
    expect(within(group).queryByRole('button', { name: /^or / })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^(begin|switch to the muted horn)$/i }));
    expect(onBegin).toHaveBeenCalledWith('mutedHorn', undefined, undefined, 8);
  });

  it('reads seven of seven in the last circuit once all 49 are cleared', async () => {
    await intro({ at: 1, reached: 50 });
    const last = screen.getByRole('button', { name: /^Circuit 7,/ });
    expect(last.getAttribute('aria-label')).toBe('Circuit 7, Lot 49: 7 of 7 cleared');
    fireEvent.click(last);
    expect(screen.getByText('Starts at Lot 43: The long round')).toBeTruthy();
  });

  it('shows a new table no list', async () => {
    await intro();
    expect(screen.queryByRole('group', { name: 'Start from' })).toBeNull();
  });
});

describe('intro: The Muted Horn’s levels', () => {
  it('offers Beginner, Standard and Expert, says what the one in force changes, and sets both house rules', async () => {
    const onChangeHouseRules = vi.fn();
    const { rerender } = render(<WelcomeModal initialGameId="mutedHorn" currentGameId="whist" onBegin={() => {}} onChangeHouseRules={onChangeHouseRules} />);
    await screen.findByRole('dialog', { name: /intro$/ });
    const group = screen.getByRole('group', { name: 'Level' });
    expect(within(group).getByRole('button', { name: 'Standard' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(group).getByText('One postcard each a hand')).toBeTruthy();
    fireEvent.click(within(group).getByRole('button', { name: 'Expert' }));
    expect(onChangeHouseRules).toHaveBeenLastCalledWith('mutedHorn', { easy: false, hard: true });
    // The saved rules name the level: Expert, and (set in Settings) Beginner.
    rerender(<WelcomeModal initialGameId="mutedHorn" currentGameId="whist" onBegin={() => {}} onChangeHouseRules={onChangeHouseRules} houseRules={{ mutedHorn: { hard: true } }} />);
    expect(within(screen.getByRole('group', { name: 'Level' })).getByRole('button', { name: 'Expert' }).getAttribute('aria-pressed')).toBe('true');
    rerender(<WelcomeModal initialGameId="mutedHorn" currentGameId="whist" onBegin={() => {}} onChangeHouseRules={onChangeHouseRules} houseRules={{ mutedHorn: { easy: true } }} />);
    const eased = screen.getByRole('group', { name: 'Level' });
    expect(within(eased).getByRole('button', { name: 'Beginner' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(eased).getByText('Two postcards each a hand')).toBeTruthy();
    fireEvent.click(within(eased).getByRole('button', { name: 'Standard' }));
    expect(onChangeHouseRules).toHaveBeenLastCalledWith('mutedHorn', { easy: false, hard: false });
  });

  it('a game with no levels has no such choice', async () => {
    render(<WelcomeModal initialGameId="hearts" currentGameId="whist" onBegin={() => {}} onChangeHouseRules={() => {}} />);
    await screen.findByRole('dialog', { name: /intro$/ });
    expect(screen.queryByRole('group', { name: 'Level' })).toBeNull();
  });
});
