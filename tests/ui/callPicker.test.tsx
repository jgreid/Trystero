// The call picker (src/ui/components/CallPicker.tsx, Under the Rose): one
// button that says the stake while closed; open, a row a player of the numbers
// that may still be named, a number already called wrong struck out, and a
// press makes the call; open, it says what a right and a wrong call move.
// Nothing at all when the viewer may not call.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { applyMove, dealHand, makeMatch } from '../../src/core/engine.js';
import type { HandState, SeatIndex } from '../../src/core/types.js';
import { underTheRose as def } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { ROSE_RIGHT_DOUBLE } from '../../src/modules/underTheRose.js';
import { CallPicker } from '../../src/ui/components/CallPicker.js';

const NAMES = ['You', 'Oedipa', 'Mucho', 'Metzger'];

/** A hand with one trick played: the seat returned is on lead to the second. */
function atSecondTrick(seed: number, houseRules: Record<string, boolean> = {}): { hand: HandState; leader: SeatIndex } {
  let s = dealHand(def, makeMatch(def, { houseRules }), mulberry32(seed));
  // Each seat turns its first card face down.
  while (s.phase.kind === 'passing') {
    const seat = s.phase.pass.selections.findIndex((x) => x === null) as SeatIndex;
    s = applyMove(def, s, { kind: 'passSelect', seat, cards: [s.hands[seat][0]!] });
  }
  while (s.phase.kind === 'bidding') s = applyMove(def, s, { kind: 'bid', seat: s.phase.bidder, bid: 1 });
  while (s.phase.kind === 'playing' && s.completedTricks.length < 1) {
    const seat = s.phase.currentPlayer;
    s = applyMove(def, s, { kind: 'play', seat, card: def.legalMoves(s, seat)[0]! });
  }
  if (s.phase.kind !== 'playing') throw new Error('not playing');
  return { hand: s, leader: s.phase.currentPlayer };
}

describe('CallPicker', () => {
  it('offers the call for the stake, then a number for every other player', () => {
    const { hand, leader } = atSecondTrick(3);
    const onChallenge = vi.fn();
    render(<CallPicker def={def} hand={hand} viewerSeat={leader} playerNames={NAMES} onChallenge={onChallenge} />);
    fireEvent.click(screen.getByRole('button', { name: 'Call a bid for 6' }));
    const target = ([0, 1, 2, 3] as const).find((s) => s !== leader)!;
    expect(screen.queryByRole('button', { name: new RegExp(`^Call ${NAMES[leader]}’?'?s bid`) })).toBeNull();
    expect(screen.getAllByRole('button', { name: new RegExp(`^Call ${NAMES[target]}'s bid: \\d$`) })).toHaveLength(8);
    fireEvent.click(screen.getByRole('button', { name: `Call ${NAMES[target]}'s bid: 2` }));
    expect(onChallenge).toHaveBeenCalledWith(target, 2);
  });

  it('says what a call wins and loses, and that a right call wins double under the house rule', () => {
    const plain = atSecondTrick(3);
    const first = render(<CallPicker def={def} hand={plain.hand} viewerSeat={plain.leader} playerNames={NAMES} onChallenge={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Call a bid for 6' }));
    expect(first.container.textContent).toContain('Right, they pay you 6. Wrong, you pay them 6.');
    first.unmount();
    const trial = atSecondTrick(3, { [ROSE_RIGHT_DOUBLE]: true });
    const second = render(<CallPicker def={def} hand={trial.hand} viewerSeat={trial.leader} playerNames={NAMES} onChallenge={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Call a bid for 6' }));
    expect(second.container.textContent).toContain('Right, they pay you 12. Wrong, you pay them 6.');
  });

  it('strikes out a number already called wrong, and shows nothing to a seat that may not call', () => {
    const { hand, leader } = atSecondTrick(3);
    const [a, b] = ([0, 1, 2, 3] as const).filter((s) => s !== leader) as [SeatIndex, SeatIndex, SeatIndex];
    const { container } = render(<CallPicker def={def} hand={hand} viewerSeat={a} playerNames={NAMES} onChallenge={() => {}} />);
    expect(container.textContent).toBe('');
    // The leader calls wrong; the picker now shows nothing to them (one call a hand).
    const called = applyMove(def, hand, { kind: 'challenge', seat: leader, target: b, bid: 7 });
    const again = render(<CallPicker def={def} hand={called} viewerSeat={leader} playerNames={NAMES} onChallenge={() => {}} />);
    expect(again.container.textContent).toBe('');
    // Put another seat on lead with the wrong call on record: that number is struck for them.
    const forA: HandState = { ...called, phase: { ...called.phase, currentPlayer: a } as HandState['phase'] };
    render(<CallPicker def={def} hand={forA} viewerSeat={a} playerNames={NAMES} onChallenge={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Call a bid for 6' }));
    const struck = screen.getByRole('button', { name: `Call ${NAMES[b]}'s bid: 7 (already called, wrong)` });
    expect((struck as HTMLButtonElement).disabled).toBe(true);
  });
});
