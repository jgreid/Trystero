// The Euchre trump picker: each selection state offers exactly the engine's
// legal calls, and every button submits the call the engine accepts.

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { TrumpPicker } from '../../src/ui/components/TrumpPicker.js';
import { applyMove, dealHand, makeMatch } from '../../src/core/engine.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { euchre } from '../../src/games/index.js';
import type { HandState, SeatIndex, TrumpCall } from '../../src/core/types.js';
import { SUIT_NAME } from '../../src/ui/data/cardLabels.js';

const S = (n: number): SeatIndex => n as SeatIndex;
const call = (state: HandState, seat: SeatIndex, c: TrumpCall): HandState =>
  applyMove(euchre, state, { kind: 'trumpCall', seat, call: c });
const toAct = (s: HandState): SeatIndex => {
  if (s.phase.kind !== 'trumpSelection') throw new Error('not selecting');
  return s.phase.toAct;
};

describe('TrumpPicker', () => {
  it('round one: order up the turned suit or pass', () => {
    const s = dealHand(euchre, makeMatch(euchre), mulberry32(1));
    const onCall = vi.fn();
    render(<TrumpPicker state={s} seat={toAct(s)} onCall={onCall} />);
    const turned = s.trump.flippedCard!;
    fireEvent.click(screen.getByRole('button', { name: `Order up ${SUIT_NAME[turned.suit]}` }));
    expect(onCall).toHaveBeenLastCalledWith({ kind: 'orderUp' });
    fireEvent.click(screen.getByRole('button', { name: 'Pass' }));
    expect(onCall).toHaveBeenLastCalledWith({ kind: 'pass' });
    expect(screen.getByText(/Turned up:/)).toBeTruthy();
  });

  it('renders nothing for a seat that is not on turn to call', () => {
    const s = dealHand(euchre, makeMatch(euchre), mulberry32(1));
    render(<TrumpPicker state={s} seat={S((toAct(s) + 1) % 4)} onCall={() => undefined} />);
    expect(screen.getByRole('button', { name: 'Pass' }).hasAttribute('disabled')).toBe(true);
  });

  it('the discard lists the dealer’s six cards and submits the one clicked', () => {
    const s0 = dealHand(euchre, makeMatch(euchre), mulberry32(2));
    const s1 = call(s0, toAct(s0), { kind: 'orderUp' });
    const onCall = vi.fn();
    render(<TrumpPicker state={s1} seat={s1.dealer} onCall={onCall} />);
    const buttons = screen.getAllByRole('button', { name: /^Discard / });
    expect(buttons).toHaveLength(6);
    fireEvent.click(buttons[0]!);
    expect(onCall).toHaveBeenCalledTimes(1);
    const submitted = onCall.mock.calls[0]![0] as TrumpCall;
    expect(submitted.kind).toBe('discard');
    if (submitted.kind !== 'discard') throw new Error('unreachable');
    expect(s1.hands[s1.dealer].some((c) => c.id === submitted.card.id)).toBe(true);
    expect(screen.getByText('Discard one')).toBeTruthy();
  });

  it('round two: the turned-down suit is unavailable, and a stuck dealer cannot pass', () => {
    let s = dealHand(euchre, makeMatch(euchre), mulberry32(3));
    const turned = s.trump.flippedCard!;
    for (let i = 0; i < 4; i++) s = call(s, toAct(s), { kind: 'pass' });
    const onCall = vi.fn();
    const { unmount } = render(<TrumpPicker state={s} seat={toAct(s)} onCall={onCall} />);
    expect(screen.getByRole('button', { name: `Name ${SUIT_NAME[turned.suit]} (not available)` }).hasAttribute('disabled')).toBe(true);
    const other = (['clubs', 'diamonds', 'hearts', 'spades'] as const).find((x) => x !== turned.suit)!;
    fireEvent.click(screen.getByRole('button', { name: `Name ${SUIT_NAME[other]}` }));
    expect(onCall).toHaveBeenLastCalledWith({ kind: 'name', suit: other });
    fireEvent.click(screen.getByRole('button', { name: 'Pass' }));
    expect(onCall).toHaveBeenLastCalledWith({ kind: 'pass' });
    unmount();
    // Three more passes: the dealer is stuck.
    for (let i = 0; i < 3; i++) s = call(s, toAct(s), { kind: 'pass' });
    expect(toAct(s)).toBe(s.dealer);
    render(<TrumpPicker state={s} seat={s.dealer} onCall={onCall} />);
    const stuck = screen.getByRole('button', { name: 'Pass (the dealer must name trump)' });
    expect(stuck.hasAttribute('disabled')).toBe(true);
    expect(stuck.textContent).toBe('Dealer must name');
  });
});
