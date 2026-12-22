// The Bots tab offers three levels by name (4.7): Beginner, Standard, Expert. The engines behind them
// (Novice, Tactician, Forecaster, the Strategist at Bridge) are not named, the test bots are not offered, and
// a game the Arena found flat (Knockout Whist) has one level, "Bot". The two testing switches are under a fold (5.0.1).

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { BotsTab } from '../../src/ui/components/SettingsModal/BotsTab.js';
import { levelName } from '../../src/ui/data/strategyMeta.js';
import type { SeatStrategyId } from '../../src/ui/data/persistence.js';
import type { GameId } from '../../src/ui/data/gameCatalog.js';

type Seats = readonly [SeatStrategyId, SeatStrategyId, SeatStrategyId, SeatStrategyId];

function tab(gameId: GameId, seats: Seats, onChangeSeat = vi.fn(), showAllHands = false) {
  render(
    <BotsTab
      gameId={gameId}
      seats={seats}
      botSpeed="normal"
      showAllHands={showAllHands}
      showBotReasoning={false}
      showBotSpeech
      onChangeSeat={onChangeSeat}
      onChangeBotSpeed={() => {}}
      onChangeShowAllHands={() => {}}
      onChangeShowBotReasoning={() => {}}
      onChangeShowBotSpeech={() => {}}
    />,
  );
  return onChangeSeat;
}

const options = (seat: string) => [...(screen.getByLabelText(seat) as HTMLSelectElement).options].map((o) => o.text);

describe('bot levels', () => {
  it('a seat is Human or one of three levels, and Expert is the game’s own expert', () => {
    const change = tab('hearts', ['human', 'novice', 'tactician', 'forecaster']);
    expect(options('West')).toEqual(['Human', 'Beginner', 'Standard', 'Expert']);
    expect((screen.getByLabelText('East') as HTMLSelectElement).selectedOptions[0]!.text).toBe('Expert');
    fireEvent.change(screen.getByLabelText('West'), { target: { value: 'forecaster' } });
    expect(change).toHaveBeenCalledWith(1, 'forecaster');
  });

  it('at Bridge, Expert is the Strategist, and a Forecaster left by an old save keeps its own name', () => {
    tab('bridge', ['human', 'strategist', 'forecaster', 'strategist']);
    expect((screen.getByLabelText('West') as HTMLSelectElement).selectedOptions[0]!.text).toBe('Expert');
    expect(options('North')).toEqual(['Human', 'Beginner', 'Standard', 'Expert', 'Forecaster']);
    expect(options('West')).toEqual(['Human', 'Beginner', 'Standard', 'Expert']);
  });

  it('a test bot is not offered, but a seat already on one shows it', () => {
    tab('whist', ['human', 'saboteur', 'forecaster', 'forecaster']);
    expect(options('West')).toEqual(['Human', 'Beginner', 'Standard', 'Expert', 'Saboteur']);
    expect(options('North')).not.toContain('Saboteur');
  });

  it('Knockout Whist has one level', () => {
    tab('knockoutWhist', ['human', 'novice', 'tactician', 'forecaster']);
    for (const seat of ['West', 'North', 'East']) {
      expect(options(seat)).toEqual(['Human', 'Bot']);
      expect((screen.getByLabelText(seat) as HTMLSelectElement).selectedOptions[0]!.text).toBe('Bot');
    }
    expect(screen.getByText('This game has one bot level.')).toBeTruthy();
  });

  it('levelName', () => {
    expect(levelName('novice', 'forecaster')).toBe('Beginner');
    expect(levelName('tactician', 'strategist')).toBe('Standard');
    expect(levelName('strategist', 'strategist')).toBe('Expert');
    expect(levelName('strategist', 'forecaster')).toBe('Strategist');
    expect(levelName('tactician', 'forecaster', true)).toBe('Bot');
  });

  it('the two testing switches sit under an Advanced fold, open only when one of them is on (5.0.1)', () => {
    tab('hearts', ['human', 'novice', 'tactician', 'forecaster']);
    const fold = screen.getByText('Advanced: for testing').closest('details')!;
    expect(fold.open).toBe(false);
    expect(fold.contains(screen.getByText('Show all hands'))).toBe(true);
    expect(fold.contains(screen.getByText('Show bot reasoning'))).toBe(true);
    expect(fold.contains(screen.getByText('Show speech bubbles'))).toBe(false);
    expect(screen.queryByText(/debug/i)).toBeNull();
  });

  it('the fold stands open when a testing switch is on', () => {
    tab('hearts', ['human', 'novice', 'tactician', 'forecaster'], vi.fn(), true);
    expect(screen.getByText('Advanced: for testing').closest('details')!.open).toBe(true);
  });
});
