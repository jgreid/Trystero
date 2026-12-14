// The Five Hundred hand summary: the contract and its result, both sides'
// points, and the 490 cap. Each side's race bar writes its sum out (what it
// had, what the hand added or took, the total), with the points as they
// reached the match (the cap included), and a side below nothing gets a scale
// that shows where nothing is. There are no per-seat columns: two sides score.
import { describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { HandSummaryModal } from '../../src/ui/components/HandSummaryModal.js';
import { dealHand, finalizeHand, makeMatch } from '../../src/core/engine.js';
import { fiveHundred } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import type { Card, HandState, SeatTuple } from '../../src/core/types.js';

const filler = (n: number, tag: string): Card[] =>
  Array.from({ length: 4 * n }, (_, i) => ({ suit: 'spades', rank: 100 + i, id: `x-${tag}-${i}` }) as unknown as Card);

/** West (seat 1) declares 7♥ and takes `tricks`; the rest go to seats 0/2. */
function scored(tricks: number): HandState {
  const s: HandState = {
    ...dealHand(fiveHundred, makeMatch(fiveHundred), mulberry32(11)),
    contract: { level: 7, strain: 'hearts', doubling: 'none', declarer: 1, dummy: 3, noDummy: true },
    wonCards: [filler(10 - tricks, 'a'), filler(tricks, 'b'), [], []],
    // Scoring counts the tricks themselves (a misère's are three cards each).
    completedTricks: Array.from({ length: 10 }, (_, i) => ({
      plays: [],
      leadSuit: null,
      trumpSuit: 'hearts' as const,
      winner: (i < tricks ? 1 : 0) as 0 | 1,
    })),
  };
  return { ...s, phase: { kind: 'scoring', result: fiveHundred.scoring(s) } };
}

function summary(tricks: number, before: SeatTuple<number>) {
  const hand = scored(tricks);
  if (hand.phase.kind !== 'scoring') throw new Error('expected scoring');
  const match = finalizeHand(fiveHundred, hand, { ...makeMatch(fiveHundred), cumulativeScores: before });
  render(
    <HandSummaryModal
      gameId="fiveHundred"
      result={hand.phase.result}
      match={match}
      playerNames={['You', 'West', 'North', 'East']}
      gameOver={false}
      winnerSeats={null}
      onContinue={() => {}}
    />,
  );
  // The match totals are said once, on the score sheet (a side a line, each with its bar); there is no "match" column beside them.
  expect(screen.queryByText('match', { selector: 'div' })).toBeNull();
  const race = screen.getByRole('group', { name: /^Race to \d+$/ });
  // No "hand" column either: the sum written before each total and the breakdown line carry the hand's points.
  expect(screen.queryByText('hand', { selector: 'div' })).toBeNull();
  return {
    race,
    sums: Array.from(race.querySelectorAll('.t-race-sum')).map((n) => n.textContent!.trim()).filter((t) => t !== ''),
    match: Array.from(race.querySelectorAll('.t-tally-total')).map((n) => n.textContent),
  };
}

describe('Five Hundred hand summary', () => {
  it('opens with the hand as a picture: a race bar a side, and the tricks in order when the hand is given', () => {
    summary(4, [100, 100, 100, 100]);
    const race = screen.getByRole('group', { name: /^Race to \d+$/ });
    expect(race.querySelectorAll('.t-race-gain').length).toBe(2); // two sides, not four seats
    expect(screen.queryByRole('img', { name: /won \d+ of 10 tricks/ })).toBeNull(); // no hand, no ribbon
    cleanup();
    const hand = scored(4);
    if (hand.phase.kind !== 'scoring') throw new Error('expected scoring');
    render(
      <HandSummaryModal
        gameId="fiveHundred"
        result={hand.phase.result}
        match={finalizeHand(fiveHundred, hand, makeMatch(fiveHundred))}
        playerNames={['You', 'West', 'North', 'East']}
        gameOver={false}
        winnerSeats={null}
        onContinue={() => {}}
        hand={hand}
      />,
    );
    // `scored(4)`: West takes four tricks, the viewer the other six.
    const ribbon = screen.getByRole('img', { name: 'Your side won 6 of 10 tricks' });
    expect(ribbon.querySelectorAll('.t-trick-pip').length).toBe(10);
  });

  it('a set contract: SET, both sides’ points, and no cap note under the target', () => {
    const rows = summary(4, [100, 100, 100, 100]);
    expect(screen.getByText('set')).toBeTruthy();
    expect(screen.getByText(/4 of 10 tricks: declarers -200, defenders 60/)).toBeTruthy();
    expect(screen.queryByText(/stop at 490/)).toBeNull();
    expect(rows.sums).toEqual(['100 + 60 =', '100 - 200 =']);
    expect(rows.match).toEqual(['160', '-100']);
    // A side below nothing: the scale reaches below it and marks nothing, and only nothing (the low end's
    // figure stood on the "0" in a narrow bar).
    expect(rows.race.querySelector('.t-race-axis')!.textContent).toBe('0to 500');
  });

  it('a side that climbs back to nothing shows the sum, not a bare 0 (the playtest "reset")', () => {
    cleanup();
    const hand = scored(7); // West makes 7♥: +200
    if (hand.phase.kind !== 'scoring') throw new Error('expected scoring');
    const match = finalizeHand(fiveHundred, hand, { ...makeMatch(fiveHundred), cumulativeScores: [40, -200, 40, -200] });
    render(<HandSummaryModal gameId="fiveHundred" result={hand.phase.result} match={match} playerNames={['You', 'West', 'North', 'East']} gameOver={false} winnerSeats={null} onContinue={() => {}} />);
    const race = screen.getByRole('group', { name: /^Race to \d+$/ });
    expect(Array.from(race.querySelectorAll('.t-race-sum')).map((n) => n.textContent!.trim())).toEqual(['40 + 30 =', '-200 + 200 =']);
    expect(Array.from(race.querySelectorAll('.t-tally-total')).map((n) => n.textContent)).toEqual(['70', '0']);
    expect(screen.getByLabelText('West & East: -200 before, plus 200 this hand, now 0 of 500')).toBeTruthy();
    // It was below nothing before the hand, so the scale still shows it.
    expect(race.querySelector('.t-race-axis')).not.toBeNull();
  });

  it('no side below nothing: the plain scale, no axis', () => {
    const rows = summary(7, [100, 100, 100, 100]);
    expect(rows.sums).toEqual(['100 + 30 =', '100 + 200 =']);
    expect(rows.race.querySelector('.t-race-axis')).toBeNull();
  });

  it('the cap: the note says what counted, and the sum agrees with the match totals', () => {
    const rows = summary(4, [450, 320, 450, 320]);
    expect(screen.getByText(/stop at 490: only a made bid wins, so only 40 counts/)).toBeTruthy();
    expect(rows.sums).toEqual(['450 + 40 =', '320 - 200 =']);
    expect(rows.match).toEqual(['490', '120']);
  });

  it('already at 490, none of the trick points count', () => {
    const rows = summary(4, [490, 320, 490, 320]);
    expect(screen.getByText(/none of them count/)).toBeTruthy();
    expect(rows.sums).toEqual(['320 - 200 =']); // nothing was added to 490, so no sum is written for it
  });
});
