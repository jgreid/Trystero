// Euchre's lone hand at the table (4.7): the trump picker's "Go alone?" switch makes the next call a lone
// one, in both rounds, and a game without the rule (Knockout Whist's namer) shows no switch.

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { TrumpPicker } from '../../src/ui/components/TrumpPicker.js';
import { applyMove, dealHand, makeMatch } from '../../src/core/engine.js';
import { euchre, knockoutWhist } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import type { HandState, SeatIndex } from '../../src/core/types.js';

const toAct = (s: HandState): SeatIndex => {
  if (s.phase.kind !== 'trumpSelection') throw new Error('not calling trump');
  return s.phase.toAct;
};

describe('going alone at the table', () => {
  it('round one: the switch makes the order-up a lone one', () => {
    const s = dealHand(euchre, makeMatch(euchre), mulberry32(4));
    const onCall = vi.fn();
    render(<TrumpPicker state={s} seat={toAct(s)} onCall={onCall} />);
    fireEvent.click(screen.getByRole('button', { name: /^Order up/ }));
    expect(onCall).toHaveBeenLastCalledWith({ kind: 'orderUp' });
    const alone = screen.getByRole('button', { name: 'Go alone?' });
    expect(alone.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(alone);
    expect(screen.getByRole('button', { name: 'Going alone: partner sits out' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: /^Order up/ }));
    expect(onCall).toHaveBeenLastCalledWith({ kind: 'orderUp', alone: true });
  });

  it('round two: the switch makes the named suit a lone one', () => {
    let s = dealHand(euchre, makeMatch(euchre), mulberry32(4));
    for (let i = 0; i < 4; i++) s = applyMove(euchre, s, { kind: 'trumpCall', seat: toAct(s), call: { kind: 'pass' } });
    const onCall = vi.fn();
    render(<TrumpPicker state={s} seat={toAct(s)} onCall={onCall} />);
    fireEvent.click(screen.getByRole('button', { name: 'Go alone?' }));
    const suit = screen.getAllByRole('button', { name: /^Name / }).find((b) => !(b as HTMLButtonElement).disabled)!;
    fireEvent.click(suit);
    expect(onCall.mock.calls[0]![0]).toMatchObject({ kind: 'name', alone: true });
  });

  it('a game without the rule shows no switch', () => {
    let s = dealHand(knockoutWhist, { ...makeMatch(knockoutWhist), handNumber: 1 }, mulberry32(4));
    if (s.phase.kind !== 'trumpSelection') {
      // The first hand turns its trump; any later hand has a namer. Nothing to show then.
      s = { ...s, phase: { kind: 'trumpSelection', toAct: 0, round: 1, passes: [], maker: null, awaitingDiscard: false, namer: 0 } };
    }
    render(<TrumpPicker state={s} seat={toAct(s)} onCall={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Go alone?' })).toBeNull();
  });
});
