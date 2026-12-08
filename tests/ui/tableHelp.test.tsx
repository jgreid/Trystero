// The 3.1 redesign's table settings: tap-then-confirm in <HandFan> (first tap raises a
// card, a second tap plays it, another card moves the raise), the density and
// card-play fields surviving sanitizeSettings (unknown values dropped), and
// the "New to this game?" banner's two answers.

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { dealHand, makeMatch } from '../../src/core/engine.js';
import { whist } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { HandFan } from '../../src/ui/components/HandFan.js';
import { NewToGame } from '../../src/ui/components/NewToGame.js';
import { DEFAULT_SETTINGS, sanitizeSettings } from '../../src/ui/data/persistence.js';
import type { HandState } from '../../src/core/types.js';

function myLead(): HandState {
  const dealt = dealHand(whist, makeMatch(whist), mulberry32(4));
  return { ...dealt, phase: { kind: 'playing', currentPlayer: 0, trick: { leadSuit: null, plays: [] }, tricksPlayed: 0 } } as HandState;
}

describe('<HandFan confirm>', () => {
  it('first tap raises, a second tap on the same card plays it', () => {
    const onPlay = vi.fn();
    render(<HandFan def={whist} state={myLead()} enabled onPlay={onPlay} confirm />);
    const [a, b] = screen.getAllByRole('button', { name: /^Play / });
    fireEvent.click(a!);
    expect(onPlay).not.toHaveBeenCalled();
    expect(a!.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Tap it again to play')).toBeTruthy();
    fireEvent.click(b!);
    expect(a!.getAttribute('aria-pressed')).toBe('false');
    expect(b!.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(b!);
    expect(onPlay).toHaveBeenCalledTimes(1);
  });

  it('without confirm one tap plays', () => {
    const onPlay = vi.fn();
    render(<HandFan def={whist} state={myLead()} enabled onPlay={onPlay} />);
    fireEvent.click(screen.getAllByRole('button', { name: /^Play / })[0]!);
    expect(onPlay).toHaveBeenCalledTimes(1);
  });
});

describe('table settings persistence', () => {
  it('keeps known densities per shipped game and a known card-play mode', () => {
    const s = sanitizeSettings({ ...DEFAULT_SETTINGS, density: { bridge: 'learn', hearts: 'loud', nope: 'play' }, cardPlay: 'tap' });
    expect(s.density).toEqual({ bridge: 'learn' });
    expect(s.cardPlay).toBe('tap');
    const t = sanitizeSettings({ ...DEFAULT_SETTINGS, cardPlay: 'swipe' });
    expect(t.cardPlay).toBeUndefined();
    expect(t.density).toBeUndefined();
  });
});

describe('<NewToGame>', () => {
  it('answers new or not', () => {
    const onAnswer = vi.fn();
    render(<NewToGame gameName="Bridge" onAnswer={onAnswer} />);
    expect(screen.getByRole('status').textContent).toContain('New to Bridge?');
    fireEvent.click(screen.getByRole('button', { name: "I'm new" }));
    fireEvent.click(screen.getByRole('button', { name: 'I know it' }));
    expect(onAnswer.mock.calls).toEqual([[true], [false]]);
  });
});
