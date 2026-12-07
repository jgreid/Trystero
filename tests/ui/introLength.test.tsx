// The match length offered on a game's intro (canonical-rules review,
// 2026-12-07): Oh Hell and Wizard default to their full series, so the short
// game is one tap away before the first deal; a game without a described
// length shows no chooser; Begin reports the choice.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { WelcomeModal } from '../../src/ui/components/WelcomeModal.js';

describe('intro: match length', () => {
  it('Oh Hell offers its lengths, describes the one chosen, and Begin reports it', () => {
    const onBegin = vi.fn();
    render(<WelcomeModal initialGameId="ohHell" currentGameId="whist" onBegin={onBegin} />);
    const group = screen.getByRole('group', { name: 'Match length' });
    expect(within(group).getByRole('button', { name: 'Full game' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(group).getByText('19 hands: 10 cards each, down to 1, and back up to 10')).toBeTruthy();
    fireEvent.click(within(group).getByRole('button', { name: 'Short' }));
    expect(within(group).getByText('10 hands: 10 cards each, down to 1')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^(begin|switch to oh hell)$/i }));
    expect(onBegin).toHaveBeenCalledWith('ohHell', 10);
  });

  it('Wizard offers the short game of every other round', () => {
    render(<WelcomeModal initialGameId="wizard" currentGameId="whist" onBegin={() => {}} />);
    const group = screen.getByRole('group', { name: 'Match length' });
    fireEvent.click(within(group).getByRole('button', { name: 'Short' }));
    expect(within(group).getByText('8 rounds: 1 card each, then 3, 5, up to 15')).toBeTruthy();
  });

  it('a game played to a score has no chooser, and Begin reports no length', () => {
    const onBegin = vi.fn();
    render(<WelcomeModal initialGameId="hearts" currentGameId="whist" onBegin={onBegin} />);
    expect(screen.queryByRole('group', { name: 'Match length' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^(begin|switch to hearts)$/i }));
    expect(onBegin).toHaveBeenCalledWith('hearts', undefined);
  });
});
