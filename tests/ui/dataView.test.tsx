// The table's Data view: the header's "Data" button and the sheet it opens
// (Header, TableLayout, AppShell's sheet state), and what DataPanels puts in
// it. Covers: the button exists only when the table has data; it opens a
// dialog named "Data" holding the data panels and not the log; the log's own
// sheet ("Scores") carries the log and then the data, which is how a phone
// reaches them; DataPanels says so when it has nothing, draws no pack map
// when the caller withholds it, and shows the per-seat stats open.
// Which widths show the button is CSS (play.css): e2e/local.spec.ts covers it.

import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { dealHand, makeMatch } from '../../src/core/engine.js';
import { whist } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { AppShell } from '../../src/ui/components/AppShell.js';
import DataPanels from '../../src/ui/components/DataPanels.js';
import { Header } from '../../src/ui/components/Header.js';
import { TableLayout } from '../../src/ui/components/TableLayout.js';
import type { HandState } from '../../src/core/types.js';

const NAMES = ['You', 'West', 'North', 'East'] as const;

function page(data?: string) {
  return render(
    <AppShell header={<Header gameName="Whist" />}>
      <TableLayout table={<div>felt</div>} dock={<div>hand</div>} log={<div>the log</div>} {...(data !== undefined ? { data: <div>{data}</div> } : {})} />
    </AppShell>,
  );
}

function hand(): HandState {
  const dealt = dealHand(whist, makeMatch(whist), mulberry32(4));
  return { ...dealt, phase: { kind: 'playing', currentPlayer: 0, trick: { leadSuit: null, plays: [] }, tricksPlayed: 0 } } as HandState;
}

describe('the Data view', () => {
  it('a table with nothing for it shows no Data button', () => {
    page();
    expect(screen.queryByRole('button', { name: 'Data' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Scores' })).toBeTruthy();
  });

  it('the Data button opens a dialog with the data panels, not the log; its button shuts it', () => {
    page('the pack');
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Data' }));
    const sheet = screen.getByRole('dialog', { name: 'Data' });
    expect(within(sheet).getByText('the pack')).toBeTruthy();
    expect(within(sheet).queryByText('the log')).toBeNull();
    fireEvent.click(within(sheet).getByRole('button', { name: /back to the table/i }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('the log’s sheet carries the log and then the data (a phone has the one button)', () => {
    page('the pack');
    fireEvent.click(screen.getByRole('button', { name: 'Scores' }));
    const sheet = screen.getByRole('dialog', { name: 'Scores and history' });
    expect(sheet.textContent).toMatch(/the log.*the pack/);
  });
});

describe('DataPanels', () => {
  const stats = { handHistory: [{ handNumber: 1, handScores: [7, 2, 2, 2], cumulativeScores: [7, 2, 2, 2] }], strategies: ['human', 'tactician', 'tactician', 'tactician'] as const, lowScoreWins: false, onReset: () => {} };

  it('in play it maps the pack; with the map withheld and no hand scored it says there is nothing yet', () => {
    const { container, rerender } = render(<DataPanels def={whist} hand={hand()} viewerSeat={0} playerNames={NAMES} map />);
    expect(container.querySelector('table')).toBeTruthy();
    rerender(<DataPanels def={whist} hand={hand()} viewerSeat={0} playerNames={NAMES} map={false} />);
    expect(container.querySelector('table')).toBeNull();
    expect(container.textContent).toMatch(/nothing yet/i);
  });

  it('the per-seat stats are open here, and the match line waits for a second hand', () => {
    const { container, rerender } = render(<DataPanels def={{ ...whist, partnerships: undefined } as unknown as typeof whist} hand={hand()} viewerSeat={0} playerNames={NAMES} map={false} history={[[7, 2, 2, 2]]} stats={stats} />);
    expect(container.querySelector('details')?.open).toBe(true);
    expect(container.querySelector('svg')).toBeNull();
    rerender(<DataPanels def={{ ...whist, partnerships: undefined } as unknown as typeof whist} hand={hand()} viewerSeat={0} playerNames={NAMES} map={false} history={[[7, 2, 2, 2], [9, 8, 4, 5]]} stats={stats} />);
    expect(container.querySelector('svg')?.getAttribute('aria-label')).toMatch(/score after each hand/i);
  });
});
