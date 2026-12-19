// What moves on the table, and what does not make a sound unless asked:
// - a card just played arrives from its own seat (TrickArea `.t-play-in` with
//   the seat's direction), and in a resolved trick only the last card does;
// - the take-back slip drops its count on a phone but keeps it in its name;
// - the your-turn tick is off unless the saved settings say `sound: true`,
//   and anything else stored there is dropped.

import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TrickArea } from '../../src/ui/components/TrickArea.js';
import { TakeBackButton } from '../../src/ui/components/TakeBackButton.js';
import { VisualTab } from '../../src/ui/components/SettingsModal/VisualTab.js';
import { sanitizeSettings } from '../../src/ui/data/persistence.js';
import type { ActiveTrick, Card, CompletedTrick, SeatIndex } from '../../src/core/types.js';

const NAMES = ['You', 'West', 'North', 'East'] as const;
const c = (suit: Card['suit'], rank: number): Card => ({ suit, rank, id: `${suit}-${rank}` }) as Card;
const plays = (n: number) => ([1, 2, 3, 0] as SeatIndex[]).slice(0, n).map((seat, i) => ({ seat, card: c('hearts', 5 + i) }));
const from = (el: Element) => {
  const mover = el.querySelector<HTMLElement>('.t-play-in');
  return mover ? [mover.style.getPropertyValue('--from-x'), mover.style.getPropertyValue('--from-y')] : null;
};

describe('a played card arrives from its seat', () => {
  it('each card in the open trick comes from its own side of the table', () => {
    const trick: ActiveTrick = { leadSuit: 'hearts', plays: plays(4) } as ActiveTrick;
    render(<TrickArea trick={trick} trumpSuit={null} lastTrick={null} playerNames={NAMES} />);
    const cards = screen.getAllByTestId('trick-card');
    // Seats 1, 2, 3, 0 seen from seat 0: west, north, east, south.
    expect(cards.map(from)).toEqual([
      ['-90px', '0px'],
      ['0px', '-70px'],
      ['90px', '0px'],
      ['0px', '120px'],
    ]);
  });

  it('in the resolved trick only the card that completed it arrives', () => {
    const resolved: CompletedTrick = { winner: 2, leadSuit: 'hearts', trumpSuit: null, plays: plays(4) } as CompletedTrick;
    render(<TrickArea trick={{ leadSuit: null, plays: [] } as ActiveTrick} trumpSuit={null} lastTrick={resolved} resolved={resolved} playerNames={NAMES} />);
    const cards = screen.getAllByTestId('trick-card');
    expect(cards.map((el) => from(el) !== null)).toEqual([false, false, false, true]);
    expect(screen.getByTestId('trick-result').textContent).toContain('Wins');
  });
});

describe('the take-back slip', () => {
  it('keeps the count in its name and marks it as droppable on a phone', () => {
    render(<TakeBackButton kind="rewind" left={3} onTakeBack={() => {}} />);
    const button = screen.getByRole('button', { name: 'Take back your last move (3 left this hand)' });
    expect(button.textContent).toBe('Take back · 3 left');
    expect(button.querySelector('.t-hide-phone')?.textContent).toBe(' · 3 left');
    expect(button.parentElement?.className).toContain('t-slip');
  });
});

describe('the your-turn tick', () => {

  it('is off unless the saved settings turn it on', () => {
    expect(sanitizeSettings({}).sound).toBeUndefined();
    expect(sanitizeSettings({ sound: true }).sound).toBe(true);
    expect(sanitizeSettings({ sound: 'yes' }).sound).toBeUndefined();
    expect(sanitizeSettings({ sound: false }).sound).toBeUndefined();
  });

  it('has its switch in Settings, off by default', () => {
    const noop = () => {};
    render(
      <VisualTab theme="night" reducedMotion={false} onChangeTheme={noop} onChangeReducedMotion={noop} density="play" onChangeDensity={noop} cardPlay="auto" onChangeCardPlay={noop} look="parlor" onChangeLook={noop} sound={false} onChangeSound={noop} textSize="standard" onChangeTextSize={noop} contrast={false} onChangeContrast={noop} fourColour={false} onChangeFourColour={noop} />,
    );
    const toggle = screen.getByRole('switch', { name: /soft tick at your turn, a tap for each card/i });
    expect(toggle.getAttribute('aria-checked')).toBe('false');
  });
});
