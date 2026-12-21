// The comfort settings (4.8): a text-size step, stronger contrast and the
// four-colour pack, as saved settings, as what `applyComfort` writes on
// <html>, and as controls on Settings → Visual. Also the auction's
// tap-then-confirm: on a touch screen the first tap on a call says what it
// would mean and the second makes it.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { AuctionBox } from '../../src/ui/components/AuctionBox.js';
import { VisualTab } from '../../src/ui/components/SettingsModal/VisualTab.js';
import { cardInk } from '../../src/ui/data/cardLabels.js';
import { TEXT_SIZE_FACTOR, applyComfort, sanitizeSettings } from '../../src/ui/data/persistence.js';
import { dealHand, makeMatch } from '../../src/core/engine.js';
import { fiveHundred } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import type { Call } from '../../src/core/types.js';

afterEach(() => {
  cleanup();
  applyComfort(document.documentElement, undefined);
});

describe('the comfort settings, saved', () => {
  it('are absent by default and keep only values the app knows', () => {
    const plain = sanitizeSettings({});
    expect(plain.textSize).toBeUndefined();
    expect(plain.contrast).toBeUndefined();
    expect(plain.fourColour).toBeUndefined();

    const set = sanitizeSettings({ textSize: 'largest', contrast: true, fourColour: true });
    expect(set.textSize).toBe('largest');
    expect(set.contrast).toBe(true);
    expect(set.fourColour).toBe(true);

    const junk = sanitizeSettings({ textSize: 'huge', contrast: 'yes', fourColour: 1 });
    expect(junk.textSize).toBeUndefined();
    expect(junk.contrast).toBeUndefined();
    expect(junk.fourColour).toBeUndefined();
  });

  it('step the type up by less on a phone than on a wide screen', () => {
    for (const [wide, phone] of Object.values(TEXT_SIZE_FACTOR)) {
      expect(wide).toBeGreaterThan(phone);
      expect(phone).toBeGreaterThan(1);
    }
    expect(TEXT_SIZE_FACTOR.largest[0]).toBeGreaterThan(TEXT_SIZE_FACTOR.large[0]);
  });
});

describe('applyComfort', () => {
  const root = document.documentElement;
  const sheet = () => document.getElementById('t-comfort');

  it('writes nothing for a player who has set nothing', () => {
    applyComfort(root, {});
    expect(root.dataset.type).toBeUndefined();
    expect(root.dataset.contrast).toBeUndefined();
    expect(root.dataset.deck).toBeUndefined();
    expect(sheet()).toBeNull();
  });

  it('marks <html> and adds its one stylesheet, once', () => {
    applyComfort(root, { textSize: 'large', contrast: true, fourColour: true });
    expect(root.dataset.type).toBe('large');
    expect(root.dataset.contrast).toBe('more');
    expect(root.dataset.deck).toBe('four');
    const css = sheet()?.textContent ?? '';
    expect(css).toContain(`html[data-type=large]{--t-user:${TEXT_SIZE_FACTOR.large[0]}}`);
    expect(css).toContain('--t-ink-clubs');
    expect(css).toContain('html[data-contrast] *');
    // With the four-colour pack a sign off the cards follows the cards: diamonds the blue, spades the text's colour.
    expect(css).toContain('html[data-deck] *{--t-suit-spades:currentColor;--t-suit-diamonds:var(--t-deck-d)}');
    // A phone's hand is measured with the margins a larger type gives it, at both phone heights (4.9).
    expect(css.match(/html\[data-type\] \.t-fan\{--t-card-w:clamp\(36px,[^}]*rem/g)).toHaveLength(2);

    applyComfort(root, { textSize: 'largest' });
    expect(root.dataset.type).toBe('largest');
    expect(root.dataset.contrast).toBeUndefined();
    expect(root.dataset.deck).toBeUndefined();
    expect(document.querySelectorAll('#t-comfort')).toHaveLength(1);
  });

  it('takes it all away again', () => {
    applyComfort(root, { fourColour: true });
    applyComfort(root, {});
    expect(root.dataset.deck).toBeUndefined();
    expect(sheet()).toBeNull();
  });

  it('gives stronger contrast to a device that asks for it', () => {
    applyComfort(root, {}, true);
    expect(root.dataset.contrast).toBe('more');
    expect(sheet()).not.toBeNull();
  });
});

describe('the four-colour pack', () => {
  it('routes clubs and diamonds through an ink the setting repaints, and leaves hearts and spades', () => {
    expect(cardInk('clubs')).toBe('var(--t-ink-clubs, #111)');
    expect(cardInk('diamonds')).toBe('var(--t-ink-diamonds, #c8102e)');
    expect(cardInk('hearts')).toBe('#c8102e');
    expect(cardInk('spades')).toBe('#111');
  });
});

describe('Settings → Visual', () => {
  it('offers the three, with the text size as a choice of three', () => {
    const noop = () => {};
    const onSize = vi.fn();
    const onContrast = vi.fn();
    const onFour = vi.fn();
    render(
      <VisualTab theme="night" reducedMotion={false} onChangeReducedMotion={noop} density="play" onChangeDensity={noop} cardPlay="auto" onChangeCardPlay={noop} look="parlor" onChangeTable={noop} sound={false} onChangeSound={noop} textSize="standard" onChangeTextSize={onSize} contrast={false} onChangeContrast={onContrast} fourColour={false} onChangeFourColour={onFour} />,
    );
    expect(screen.getByRole('button', { name: 'Standard' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Largest' }));
    expect(onSize).toHaveBeenCalledWith('largest');
    fireEvent.click(screen.getByRole('switch', { name: /^stronger contrast/i }));
    expect(onContrast).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole('switch', { name: /^four-colour cards/i }));
    expect(onFour).toHaveBeenCalledWith(true);
  });

  // One picker for the table (2026-12-21): Paris by night and by day (the theme with it), New York, London, and a
  // line saying what the chosen one is for. Night and Light as a switch of their own did nothing beside two looks of three.
  it('offers the table as one choice: Paris by night or by day, New York, London, each change made in one call', () => {
    const noop = () => {};
    const onTable = vi.fn();
    const tab = (theme: 'night' | 'light', look: 'parlor' | 'ledger' | 'theatre') => (
      <VisualTab theme={theme} reducedMotion={false} onChangeReducedMotion={noop} density="play" onChangeDensity={noop} cardPlay="auto" onChangeCardPlay={noop} look={look} onChangeTable={onTable} sound={false} onChangeSound={noop} textSize="standard" onChangeTextSize={noop} contrast={false} onChangeContrast={noop} fourColour={false} onChangeFourColour={noop} />
    );
    const pressed = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed');
    const { rerender } = render(tab('light', 'parlor'));
    expect(pressed('Paris by day')).toBe('true');
    expect(pressed('Paris by night')).toBe('false');
    expect(screen.getByText('The house table, in daylight.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Light' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Paris by night' }));
    expect(onTable).toHaveBeenLastCalledWith('parlor', 'night');
    fireEvent.click(screen.getByRole('button', { name: 'London' }));
    // London keeps the theme the save holds, for the day Paris comes back.
    expect(onTable).toHaveBeenLastCalledWith('theatre', 'light');
    // A look that paints its own ground is the choice whatever theme the save holds.
    rerender(tab('light', 'ledger'));
    expect(pressed('New York')).toBe('true');
    expect(pressed('Paris by day')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Paris by day' }));
    expect(onTable).toHaveBeenLastCalledWith('parlor', 'light');
  });
});

describe('an auction call on a touch screen', () => {
  const state = dealHand(fiveHundred, makeMatch(fiveHundred), mulberry32(3));
  const seat = state.phase.kind === 'auction' ? state.phase.toCall : 0;
  const picker = () => screen.getByRole('group', { name: 'Auction call picker' });
  const firstTwoBids = () => within(picker()).getAllByRole('button', { name: /^Bid \d/ }).filter((b) => !(b as HTMLButtonElement).disabled).slice(0, 2);

  it('is made by one tap where taps play at once', () => {
    const onCall = vi.fn<(call: Call) => void>();
    render(<AuctionBox def={fiveHundred} state={state} seat={seat} onCall={onCall} />);
    fireEvent.click(firstTwoBids()[0]!);
    expect(onCall).toHaveBeenCalledTimes(1);
  });

  it('is raised by the first tap, explained, and made by the second', () => {
    const onCall = vi.fn<(call: Call) => void>();
    render(<AuctionBox def={fiveHundred} state={state} seat={seat} onCall={onCall} confirm />);
    const [first, second] = firstTwoBids();
    fireEvent.click(first!);
    expect(onCall).not.toHaveBeenCalled();
    expect(first!.getAttribute('aria-pressed')).toBe('true');
    // jsdom has no matchMedia: the meaning is the notice drawn on the body.
    const notice = screen.getByTestId('call-notice');
    expect(notice.textContent).toMatch(/Worth \d+/);
    expect(notice.textContent).toContain('Tap it again to make the call.');

    // Another call takes the raise; nothing is made yet.
    fireEvent.click(second!);
    expect(onCall).not.toHaveBeenCalled();
    expect(first!.getAttribute('aria-pressed')).toBeNull();
    expect(second!.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(second!);
    expect(onCall).toHaveBeenCalledTimes(1);
    expect(onCall.mock.calls[0]![0]).toMatchObject({ kind: 'bid' });
    expect(screen.queryByTestId('call-notice')).toBeNull();
  });

  it('asks the same two taps of a pass', () => {
    const onCall = vi.fn<(call: Call) => void>();
    render(<AuctionBox def={fiveHundred} state={state} seat={seat} onCall={onCall} confirm />);
    const pass = within(picker()).getByRole('button', { name: /^Pass/ });
    fireEvent.click(pass);
    expect(onCall).not.toHaveBeenCalled();
    fireEvent.click(pass);
    expect(onCall).toHaveBeenCalledWith({ kind: 'pass' });
  });
});
