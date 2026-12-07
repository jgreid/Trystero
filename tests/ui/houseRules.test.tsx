// House rules in the UI (balance pass, 2026-12-05): Settings → Game shows one
// switch per rule the game declares (none for a game without), reflecting the
// saved choice or the rule's default; flipping it reports the rule; saved
// choices survive sanitizing and junk does not; and a local match is made
// with the saved choices (useMatch → makeMatch).

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, renderHook, screen } from '@testing-library/react';
import { GameTab } from '../../src/ui/components/SettingsModal/GameTab.js';
import { DEFAULT_SETTINGS, sanitizeSettings } from '../../src/ui/data/persistence.js';
import { useMatch } from '../../src/ui/hooks/useMatch.js';
import { euchre } from '../../src/games/index.js';

const noop = () => undefined;

describe('house rules: Settings → Game', () => {
  it('shows each rule of the game with its default, and reports a flip', () => {
    const onChangeHouseRule = vi.fn();
    render(
      <GameTab gameId="euchre" targetScore={undefined} onChangeGameId={noop} onChangeTargetScore={noop} onChangeHouseRule={onChangeHouseRule} />,
    );
    const toggle = screen.getByRole('switch', { name: 'Dealer’s partner can’t order up' });
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(toggle);
    expect(onChangeHouseRule).toHaveBeenCalledWith('dealersPartnerPasses', true);
  });

  it('reflects a saved choice over the default', () => {
    render(
      <GameTab
        gameId="euchre"
        targetScore={undefined}
        onChangeGameId={noop}
        onChangeTargetScore={noop}
        houseRules={{ dealersPartnerPasses: true }}
        onChangeHouseRule={noop}
      />,
    );
    expect(screen.getByRole('switch', { name: 'Dealer’s partner can’t order up' }).getAttribute('aria-checked')).toBe('true');
  });

  it('shows no switch for a game without house rules', () => {
    render(<GameTab gameId="cutthroatWhist" targetScore={undefined} onChangeGameId={noop} onChangeTargetScore={noop} onChangeHouseRule={noop} />);
    expect(screen.queryByRole('switch')).toBeNull();
  });
});

describe('house rules: saved settings', () => {
  it('keeps boolean choices for shipped games and drops the rest', () => {
    const s = sanitizeSettings({
      ...DEFAULT_SETTINGS,
      houseRules: { euchre: { dealersPartnerPasses: true, bogus: 'x' }, notAGame: { a: true }, hearts: 'no' },
    });
    expect(s.houseRules).toEqual({ euchre: { dealersPartnerPasses: true } });
    expect(sanitizeSettings({ ...DEFAULT_SETTINGS }).houseRules).toBeUndefined();
  });

  it('a local match is made with the chosen rules', () => {
    const { result } = renderHook(() =>
      useMatch({ def: euchre, seats: ['human', 'human', 'human', 'human'], seed: 1, houseRules: { dealersPartnerPasses: true } }),
    );
    expect(result.current.match.houseRules).toEqual({ dealersPartnerPasses: true });
    expect(result.current.hand.phase).toMatchObject({ kind: 'trumpSelection', partnerPasses: true });
  });
});
