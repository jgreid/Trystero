// <RemoteTakeBack> (wire v8 take-backs with friends): shows the asker's
// "Take back · N left" while the server allows it, "Asking the table…" while
// their request waits, and Allow / No to a player the request waits on.
// Nothing for a spectator, between hands, or for a player not being asked.

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { RemoteTakeBack } from '../../src/ui/components/RemoteTakeBack.js';
import type { TakeBackStatus } from '../../src/wire/types.js';

const NAMES = ['You', 'Ann', 'Ben', 'Cy'] as const;
const idle: TakeBackStatus = { canRequest: [true, false, false, false], left: [3, 4, 4, 4], pending: null };
const asking: TakeBackStatus = { canRequest: [false, false, false, false], left: [3, 4, 4, 4], pending: { from: 1, awaiting: [0, 2], timeoutMs: 12_000 } };

describe('<RemoteTakeBack>', () => {
  it('offers your own take-back with the count, and sends the request', () => {
    const onRequest = vi.fn();
    render(<RemoteTakeBack status={idle} seat={0} playerNames={NAMES} live onRequest={onRequest} onAnswer={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Ask to take back your last move (3 left this hand)' }));
    expect(onRequest).toHaveBeenCalledTimes(1);
  });

  it('asks a player the request waits on, with Allow and No', () => {
    const onAnswer = vi.fn();
    render(<RemoteTakeBack status={asking} seat={0} playerNames={NAMES} live onRequest={() => {}} onAnswer={onAnswer} />);
    expect(screen.getByRole('alertdialog').textContent).toContain('Ann asks to take back their last move.');
    expect(screen.getByRole('alertdialog').textContent).toContain('12 s');
    fireEvent.click(screen.getByRole('button', { name: 'Allow' }));
    fireEvent.click(screen.getByRole('button', { name: 'No' }));
    expect(onAnswer.mock.calls).toEqual([[true], [false]]);
  });

  it('tells the asker who has still to answer', () => {
    render(<RemoteTakeBack status={asking} seat={1} playerNames={['Ann', 'You', 'Ben', 'Cy']} live onRequest={() => {}} onAnswer={() => {}} />);
    expect(screen.getByRole('status').textContent).toContain('waiting for Ann, Ben');
  });

  it('shows nothing to a player not asked, a spectator, or between hands', () => {
    const { container, rerender } = render(<RemoteTakeBack status={asking} seat={3} playerNames={NAMES} live onRequest={() => {}} onAnswer={() => {}} />);
    expect(container.textContent).toBe('');
    rerender(<RemoteTakeBack status={idle} seat={null} playerNames={NAMES} live onRequest={() => {}} onAnswer={() => {}} />);
    expect(container.textContent).toBe('');
    rerender(<RemoteTakeBack status={null} seat={0} playerNames={NAMES} live onRequest={() => {}} onAnswer={() => {}} />);
    expect(container.textContent).toBe('');
  });
});
