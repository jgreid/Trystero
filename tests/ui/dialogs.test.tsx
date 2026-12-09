// V3_HARDENING_PLAN E8: every dialog traps focus, closes on Esc where it has a
// close action, and hands focus back to its opener; the replay scrubber steps
// once per arrow key.

import { describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { backdropClose, useDialog } from '../../src/ui/hooks/useDialog.js';
import { ReplayViewer } from '../../src/ui/components/ReplayViewer.js';
import { applyMove, dealHand, makeMatch } from '../../src/core/engine.js';
import { whist } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import type { HandState, SeatIndex } from '../../src/core/types.js';

function Dialog({ onClose }: { onClose?: () => void }) {
  const ref = useDialog<HTMLDivElement>(onClose);
  return (
    <div data-testid="backdrop" onClick={backdropClose(onClose ?? (() => {}))}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Test dialog">
        <button type="button">first</button>
        <button type="button">last</button>
      </div>
    </div>
  );
}

function Opener({ closable = true }: { closable?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        open
      </button>
      {open && <Dialog {...(closable ? { onClose: () => setOpen(false) } : {})} />}
    </>
  );
}

describe('useDialog (E8)', () => {
  it('moves focus in, wraps Tab at both ends, closes on Esc and returns focus to the opener', () => {
    render(<Opener />);
    const opener = screen.getByRole('button', { name: 'open' });
    opener.focus();
    fireEvent.click(opener);
    const first = screen.getByRole('button', { name: 'first' });
    const last = screen.getByRole('button', { name: 'last' });
    expect(document.activeElement).toBe(first);

    last.focus();
    fireEvent.keyDown(last, { key: 'Tab' });
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);

    fireEvent.keyDown(last, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('takes focus without scrolling the dialog (the hand summary opened at its foot on a phone)', () => {
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    render(<Opener />);
    fireEvent.click(screen.getByRole('button', { name: 'open' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'first' }));
    expect(focus).toHaveBeenLastCalledWith({ preventScroll: true });
    focus.mockRestore();
  });

  it('closes on Esc even after focus has fallen out of the dialog (F3)', () => {
    render(<Opener />);
    fireEvent.click(screen.getByRole('button', { name: 'open' }));
    // A focused control that disables itself drops focus to <body>.
    (document.activeElement as HTMLElement | null)?.blur();
    expect(document.activeElement).toBe(document.body);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('with one dialog over another, Esc closes only the top one', () => {
    function Stacked() {
      const [under, setUnder] = useState(true);
      const [over, setOver] = useState(true);
      return (
        <>
          {under && <Dialog onClose={() => setUnder(false)} />}
          {over && <Dialog onClose={() => setOver(false)} />}
        </>
      );
    }
    render(<Stacked />);
    expect(screen.getAllByRole('dialog')).toHaveLength(2);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryAllByRole('dialog')).toHaveLength(0);
  });

  it('ignores Esc when the dialog has no close action', () => {
    render(<Opener closable={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'open' }));
    fireEvent.keyDown(screen.getByRole('button', { name: 'first' }), { key: 'Escape' });
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('closes on a backdrop click but not on a click inside the dialog', () => {
    const onClose = vi.fn();
    render(<Dialog onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'first' }));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('backdrop'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('ReplayViewer keyboard (K16)', () => {
  // A dealt Whist hand and the first four plays: five snapshots.
  const snapshots: HandState[] = [dealHand(whist, makeMatch(whist), mulberry32(3))];
  for (let i = 0; i < 4; i++) {
    const s = snapshots.at(-1)!;
    if (s.phase.kind !== 'playing') break;
    const seat = s.phase.currentPlayer as SeatIndex;
    const card = whist.legalMoves(s, seat)[0]!;
    snapshots.push(applyMove(whist, s, { kind: 'play', seat, card }));
  }
  const names = ['You', 'B', 'C', 'D'] as const;

  const step = () => screen.getByText(/^step \d+ \//).textContent;

  it('steps once per arrow key from the dialog, and leaves the focused slider to itself', () => {
    render(<ReplayViewer snapshots={snapshots} playerNames={names} onClose={() => {}} />);
    expect(step()).toMatch(/^step 1 \/ 5/);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'ArrowRight' });
    expect(step()).toMatch(/^step 2 \/ 5/);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'End' });
    expect(step()).toMatch(/^step 5 \/ 5/);
    // The range input moves itself natively; the window handler must not
    // step a second time on the same key.
    const slider = screen.getByRole('slider', { name: 'Replay position' });
    fireEvent.keyDown(slider, { key: 'ArrowLeft' });
    expect(step()).toMatch(/^step 5 \/ 5/);
  });

  it('closes on Esc', () => {
    const onClose = vi.fn();
    render(<ReplayViewer snapshots={snapshots} playerNames={names} onClose={onClose} />);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
