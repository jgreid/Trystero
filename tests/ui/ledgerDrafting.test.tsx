// The markup hooks the Ledger look's drafting conventions draw on (looks.css):
// the header's title-block cells, the dimension line's length under a seat's
// tricks (which must not give away a hidden bid), and the north arrow on a pass.

import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Header } from '../../src/ui/components/Header.js';
import { TricksBoard } from '../../src/ui/components/TricksBoard.js';
import { PassPicker } from '../../src/ui/components/PassPicker.js';
import { dealHand, makeMatch } from '../../src/core/engine.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { hearts, ohHell } from '../../src/games/index.js';
import type { HandState } from '../../src/core/types.js';

const NAMES = ['You', 'West', 'North', 'East'] as const;

describe('the Ledger look: drafting hooks', () => {
  it('title block: the header carries the match facts as captioned cells', () => {
    const { container } = render(<Header gameName="Spades" sheet={[['Sheet', 'Hand 3'], ['Target', '500'], ['Dealt by', 'West']]} />);
    const cells = [...container.querySelectorAll('.t-sheet')].map((c) => [c.getAttribute('data-k'), c.textContent]);
    expect(cells).toEqual([['Sheet', 'Hand 3'], ['Target', '500'], ['Dealt by', 'West']]);
    // Without the facts (remote play, the daily board) there are no cells.
    const bare = render(<Header gameName="Spades" />);
    expect(bare.container.querySelector('.t-sheet')).toBeNull();
  });

  it('dimension line: as long as the bid, and absent for a bid that is hidden', () => {
    const dealt = dealHand(ohHell, makeMatch(ohHell), mulberry32(2));
    const open = { ...dealt, bids: [3, 1, null, 2] } as unknown as HandState;
    const first = render(<TricksBoard state={open} playerNames={NAMES} cumulativeScores={[0, 0, 0, 0]} bids viewerSeat={0} />);
    const dims = [...first.container.querySelectorAll<HTMLElement>('.t-dim')].map((d) => d.style.getPropertyValue('--bid'));
    expect(dims).toEqual(['3', '1', '', '2']);
    first.unmount();
    const secret = { ...open, hiddenBids: [true, true, true, true] } as unknown as HandState;
    const second = render(<TricksBoard state={secret} playerNames={NAMES} cumulativeScores={[0, 0, 0, 0]} bids viewerSeat={0} />);
    const hidden = [...second.container.querySelectorAll<HTMLElement>('.t-dim')].map((d) => d.style.getPropertyValue('--bid'));
    expect(hidden, 'only the viewer’s own bid has a length').toEqual(['3', '', '', '']);
  });

  it('north arrow: the pass names its direction for the needle', () => {
    const s = dealHand(hearts, makeMatch(hearts), mulberry32(3));
    const { container } = render(<PassPicker def={hearts} state={s} onCommit={() => undefined} receiverName="West" />);
    expect(screen.getByRole('group', { name: /^Pass 3 cards/ })).toBeTruthy();
    expect(container.querySelector('.t-north')?.getAttribute('data-d')).toBe('left');
  });
});
