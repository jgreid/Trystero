// "Whatever you are deciding gets the space, and what you have chosen is
// unmistakable" (DESIGN_ETHOS rule 4): the pass picker marks its chosen cards
// as pressed, names them in words and stands the rest back once the pass is
// full; the bid picker strikes out the dealer's forbidden bid.

import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { PassPicker } from '../../src/ui/components/PassPicker.js';
import { BidPicker } from '../../src/ui/components/BidPicker.js';
import { dealHand, makeMatch } from '../../src/core/engine.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { hearts } from '../../src/games/index.js';

describe('a decision takes the stage', () => {
  it('pass: chosen cards are pressed and named; with the pass full the rest stand back', () => {
    const s = dealHand(hearts, makeMatch(hearts), mulberry32(3));
    expect(s.phase.kind).toBe('passing');
    render(<PassPicker def={hearts} state={s} onCommit={() => undefined} receiverName="West" />);
    const cards = screen.getAllByRole('button', { name: /^Pass / }).filter((b) => b.getAttribute('aria-pressed') !== null);
    expect(cards.length).toBe(13);
    for (const c of cards.slice(0, 3)) fireEvent.click(c);
    const now = screen.getAllByRole('button', { name: /^Pass / }).filter((b) => b.getAttribute('aria-pressed') !== null);
    const picked = now.filter((b) => b.getAttribute('aria-pressed') === 'true');
    expect(picked.length).toBe(3);
    // Lifted well clear of the row, by a share of the card's own height.
    for (const b of picked) expect(b.style.transform).toBe('translateY(-24%)');
    expect(screen.getByText(/3 of 3 chosen/).textContent).toMatch(/chosen: \S+ \S+ \S+$/);
    const rest = now.filter((b) => b.getAttribute('aria-pressed') === 'false');
    expect(rest.length).toBe(10);
    for (const b of rest) expect(Number(b.style.opacity)).toBeLessThan(1);
  });

  it('bid: the forbidden bid is disabled and struck out, the others are not', () => {
    render(<BidPicker maxBid={5} hookForbidden={2} onPick={() => undefined} />);
    const two = screen.getByRole('button', { name: /2/ }) as HTMLButtonElement;
    expect(two.disabled).toBe(true);
    expect(two.style.textDecoration).toBe('line-through');
    const three = screen.getByRole('button', { name: /3/ }) as HTMLButtonElement;
    expect(three.disabled).toBe(false);
    expect(three.style.textDecoration).toBe('');
  });
});
