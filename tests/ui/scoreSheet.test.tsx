// The score sheet: in a partnership game the column's stats panel is the
// match hand by hand, a row a hand, with each side's change and running total
// (the paper sheet a Five Hundred table keeps). A game without partnerships
// keeps the per-seat wins / average / total panel.
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { StatsPanel } from '../../src/ui/components/StatsPanel.js';

const base = {
  strategies: ['human', 'tactician', 'tactician', 'tactician'] as const,
  playerNames: ['You', 'West', 'North', 'East'] as const,
  lowScoreWins: false,
  onReset: () => {},
};
// A set 7♠ (-140), the same bid made (+140, back to nothing), then a hand where the cap held points back.
const log = [
  { handNumber: 1, handScores: [40, -140, 40, -140], cumulativeScores: [40, -140, 40, -140] },
  { handNumber: 2, handScores: [30, 140, 30, 140], cumulativeScores: [70, 0, 70, 0] },
  { handNumber: 3, handScores: [0, 0, 0, 0], cumulativeScores: [70, 0, 70, 0] },
  { handNumber: 4, handScores: [60, -200, 60, -200], cumulativeScores: [110, -200, 110, -200] },
];

describe('score sheet', () => {
  it('a partnership game: a row a hand, a side each, change and running total', () => {
    render(<StatsPanel {...base} handHistory={log} sides={[[0, 2], [1, 3]]} />);
    const table = screen.getByRole('table', { name: /score sheet/i });
    const rows = Array.from(table.querySelectorAll('tbody tr')).map((tr) => Array.from(tr.children).map((c) => c.textContent));
    expect(rows).toEqual([
      ['1', '+40', '40', '-140', '-140'],
      ['2', '+30', '70', '+140', '0'],
      ['3', '–', '70', '–', '0'], // thrown in
      ['4', '+40', '110', '-200', '-200'], // the change is what reached the total, not the 60 scored
    ]);
    expect(table.querySelectorAll('thead th')[1]!.textContent).toBe('You & North');
    // The per-seat panel (and its reset button) is not drawn.
    expect(screen.queryByText(/stats/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /reset/i })).toBeNull();
  });

  it('a log that starts mid-match takes its first change from the hand’s points', () => {
    render(<StatsPanel {...base} handHistory={log.slice(1, 2)} sides={[[0, 2], [1, 3]]} />);
    const cells = Array.from(screen.getByRole('table').querySelectorAll('tbody td')).map((c) => c.textContent);
    expect(cells).toEqual(['2', '+30', '70', '+140', '0']);
  });

  it('no partnerships: the per-seat panel', () => {
    render(<StatsPanel {...base} handHistory={log} />);
    expect(screen.getByText(/stats · 4 hands/i)).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('nothing before the first hand ends', () => {
    const { container } = render(<StatsPanel {...base} handHistory={[]} sides={[[0, 2], [1, 3]]} />);
    expect(container.textContent).toBe('');
  });
});
