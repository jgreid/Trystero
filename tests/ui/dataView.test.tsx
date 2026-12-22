// The table's Data view: the header's "Data" button and the sheet it opens
// (Header, TableLayout, AppShell's sheet state), and what DataPanels puts in
// it. Covers: the button exists only when the table has data; it opens a
// dialog named "Data" holding the data panels and not the log; the log's own
// sheet ("Scores") carries the log and then the data, which is how a phone
// reaches them; DataPanels shows the per-seat stats open, the match line from
// the second scored hand, and never the pack map (played cards are not open
// information: that aid is the Beginner level's alone).
// Which widths show the button is CSS (play.css): e2e/local.spec.ts covers it.

import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { whist } from '../../src/games/index.js';
import { AppShell } from '../../src/ui/components/AppShell.js';
import DataPanels from '../../src/ui/components/DataPanels.js';
import { Header } from '../../src/ui/components/Header.js';
import { TableLayout } from '../../src/ui/components/TableLayout.js';

const NAMES = ['You', 'West', 'North', 'East'] as const;

function page(data?: string) {
  return render(
    <AppShell header={<Header gameName="Whist" />}>
      <TableLayout table={<div>felt</div>} dock={<div>hand</div>} log={<div>the log</div>} {...(data !== undefined ? { data: <div>{data}</div> } : {})} />
    </AppShell>,
  );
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

  it('a solo table (the daily hand) marks its layout so the column stands down and Scores opens the log', () => {
    const { container } = render(
      <AppShell header={<Header gameName="Daily Hearts" />}>
        <TableLayout solo table={<div>felt</div>} dock={<div>hand</div>} log={<div>the log</div>} />
      </AppShell>,
    );
    expect(container.querySelector('.t-layout')!.classList.contains('t-solo')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Scores' }));
    expect(within(screen.getByRole('dialog', { name: 'Scores and history' })).getByText('the log')).toBeTruthy();
  });
});

describe('DataPanels', () => {
  const stats = { handHistory: [{ handNumber: 1, handScores: [7, 2, 2, 2], cumulativeScores: [7, 2, 2, 2] }], strategies: ['human', 'tactician', 'tactician', 'tactician'] as const, lowScoreWins: false, onReset: () => {} };

  it('the per-seat stats are open here, and the match line waits for a second hand', () => {
    const { container, rerender } = render(<DataPanels def={{ ...whist, partnerships: undefined } as unknown as typeof whist} viewerSeat={0} playerNames={NAMES} history={[[7, 2, 2, 2]]} stats={stats} />);
    expect(container.querySelector('details')?.open).toBe(true);
    expect(container.querySelector('svg')).toBeNull();
    rerender(<DataPanels def={{ ...whist, partnerships: undefined } as unknown as typeof whist} viewerSeat={0} playerNames={NAMES} history={[[7, 2, 2, 2], [9, 8, 4, 5]]} stats={stats} />);
    expect(container.querySelector('svg')?.getAttribute('aria-label')).toMatch(/score after each hand/i);
    // Played cards are not open information: nothing here tracks them (the pack map is Beginner's, in the column).
    expect(container.querySelector('[aria-label^="The pack"]')).toBeNull();
  });
});
