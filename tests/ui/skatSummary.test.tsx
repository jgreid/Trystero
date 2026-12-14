// The Skat hand summary's line about the declarer is the declarer's own:
// each seat's breakdown carries that seat's tricks, and the summary once read
// the first seat's (the viewer's), so a Null that came home said "Platt took
// 7 tricks" over a defender's count.
import { describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import SkatBreakdown from '../../src/ui/components/HandSummaryModal/SkatBreakdown.js';
import type { HandScoreResult } from '../../src/core/types.js';

const NAMES = ['You', 'Platt', 'Dnubietna', ''] as const;

function nullHand(tricks: readonly [number, number, number], declarer: 0 | 1 | 2): HandScoreResult {
  const won = tricks[declarer] === 0;
  const seat = (s: 0 | 1 | 2) => ({
    skat: true,
    declarer,
    isDeclarer: s === declarer,
    game: 'Null',
    declaration: { game: 'null' },
    bid: 18,
    won,
    value: 23,
    declarerPoints: 0,
    cardPoints: 0,
    tricks: tricks[s],
    schneider: false,
    schwarz: false,
    overbid: false,
    skatCards: [],
    skatPoints: 0,
    points: s === declarer ? (won ? 23 : -46) : 0,
  });
  return { scores: [0, 0, 0, 0], raw: [0, 0, 0, 0], breakdown: [seat(0), seat(1), seat(2), { emptySeat: true }] } as unknown as HandScoreResult;
}

describe('the Skat summary', () => {
  it('a Null that came home says its declarer took no trick, whatever the viewer took', () => {
    const { container } = render(<SkatBreakdown result={nullHand([7, 0, 3], 1)} playerNames={NAMES} viewerSeat={0} />);
    expect(container.textContent).toContain('Platt took no trick');
    expect(container.textContent).not.toContain('7 tricks');
    cleanup();
  });

  it('a beaten Null counts the declarer’s tricks', () => {
    const { container } = render(<SkatBreakdown result={nullHand([4, 1, 2], 1)} playerNames={NAMES} viewerSeat={0} />);
    expect(container.textContent).toContain('Platt took 1 trick');
    cleanup();
  });
});
