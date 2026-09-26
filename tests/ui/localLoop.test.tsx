// V3_HARDENING_PLAN F3: the local loop, below the e2e layer.
//   - useMatch: bot pacing, the trick-hold beat, pause/step, reset/reseed,
//     and scoring → the next deal (hand-level; the seed, snapshot and
//     throwing-bot cases live in localUx / robustness);
//   - useSettings: what it writes, what a remount reads back, persistGame /
//     clearGame;
//   - the keyboard path through a playable card, the pass picker and the
//     bid picker;
//   - <StrictMode><App/></StrictMode> mounts and deals.

import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import './setup.js';
import { useMatch } from '../../src/ui/hooks/useMatch.js';
import { useSettings } from '../../src/ui/hooks/useSettings.js';
import { App } from '../../src/ui/App.js';
import { HandFan } from '../../src/ui/components/HandFan.js';
import { PassPicker } from '../../src/ui/components/PassPicker.js';
import { BidPicker } from '../../src/ui/components/BidPicker.js';
import { BOT_SPEED_MS } from '../../src/ui/data/names.js';
import { DEFAULT_SETTINGS, STORAGE_KEY } from '../../src/ui/data/persistence.js';
import { dealHand, makeMatch } from '../../src/core/engine.js';
import { hearts, ohHell, whist } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import type { Card } from '../../src/core/types.js';

const BOTS4 = ['tactician', 'tactician', 'tactician', 'tactician'] as const;

beforeEach(() => {
  window.localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Cards on the table plus cards in completed tricks: how far play has got. */
const cardsPlayed = (h: ReturnType<typeof useMatch>['hand']) =>
  h.completedTricks.length * 4 + (h.phase.kind === 'playing' ? h.phase.trick.plays.length : 0);

describe('useMatch: the bot driver', () => {
  it('paces bot moves at the chosen speed', async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useMatch({ def: whist, seats: BOTS4, seed: 3, botSpeed: 'slow' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(BOT_SPEED_MS.slow - 50);
    });
    expect(cardsPlayed(result.current.hand)).toBe(0);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });
    expect(cardsPlayed(result.current.hand)).toBe(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(BOT_SPEED_MS.slow);
    });
    expect(cardsPlayed(result.current.hand)).toBe(2);
  });

  it('holds a completed trick on the felt before the next lead', async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useMatch({ def: whist, seats: BOTS4, seed: 3, botSpeed: 'fast' }));
    for (let i = 0; i < 10 && result.current.hand.completedTricks.length === 0; i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(BOT_SPEED_MS.fast);
      });
    }
    expect(result.current.hand.completedTricks).toHaveLength(1);
    expect(result.current.trickHoldActive).toBe(true);
    // The bots wait out the hold (1.4 s) plus their own beat.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    expect(cardsPlayed(result.current.hand)).toBe(4);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_400 + BOT_SPEED_MS.fast);
    });
    expect(result.current.trickHoldActive).toBe(false);
    expect(cardsPlayed(result.current.hand)).toBeGreaterThan(4);
  });

  it('paused, the bots wait; each step lets exactly one move through', async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useMatch({ def: whist, seats: BOTS4, seed: 3, botSpeed: 'fast', paused: true }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    expect(cardsPlayed(result.current.hand)).toBe(0);
    act(() => result.current.stepOnce());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    expect(cardsPlayed(result.current.hand)).toBe(1);
    act(() => result.current.stepOnce());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    expect(cardsPlayed(result.current.hand)).toBe(2);
  });

  it('reset deals a fresh match; with a seed, the one that seed deals', () => {
    const humans = ['human', 'human', 'human', 'human'] as const;
    const { result } = renderHook(() => useMatch({ def: whist, seats: humans, seed: 1 }));
    const first = result.current.hand;
    act(() => result.current.reset({ seed: 77 }));
    const expectedSeed = Math.floor(mulberry32(77).next() * 2 ** 32) >>> 0;
    expect(result.current.dealSeed).toBe(expectedSeed);
    expect(result.current.hand).toEqual(dealHand(whist, makeMatch(whist), mulberry32(expectedSeed)));
    expect(result.current.hand).not.toEqual(first);
    expect(result.current.match).toEqual(makeMatch(whist));
    expect(result.current.log).toEqual([]);
  });

  it('with pauseOnHandEnd, a scored hand waits for advance(), which logs it and deals the next', async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() =>
      useMatch({ def: whist, seats: BOTS4, seed: 3, botSpeed: 'fast', pauseOnHandEnd: true, targetScore: 50 }),
    );
    for (let i = 0; i < 200 && result.current.hand.phase.kind !== 'scoring'; i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2_000);
      });
    }
    expect(result.current.hand.phase.kind).toBe('scoring');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(result.current.hand.phase.kind).toBe('scoring'); // it waits
    const scoredHand = result.current.match.handNumber;
    act(() => result.current.advance());
    expect(result.current.log).toHaveLength(1);
    expect(result.current.match.handNumber).toBe(scoredHand + 1);
    expect(result.current.hand.phase.kind).toBe('playing');
    expect(result.current.hand.completedTricks).toHaveLength(0);
  });
});

describe('useSettings', () => {
  it('writes every change, and a remount reads it back', () => {
    const first = renderHook(() => useSettings());
    act(() => first.result.current.setSettings({ ...DEFAULT_SETTINGS, theme: 'light', botSpeed: 'slow', targetScore: 40 }));
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY)!) as { settings: Record<string, unknown> };
    expect(saved.settings).toMatchObject({ theme: 'light', botSpeed: 'slow', targetScore: 40 });
    first.unmount();
    const again = renderHook(() => useSettings());
    expect(again.result.current.settings).toMatchObject({ theme: 'light', botSpeed: 'slow', targetScore: 40 });
  });

  it('persistGame keeps the match for the next mount; clearGame forgets it, settings stay', () => {
    const match = makeMatch(whist);
    const hand = dealHand(whist, match, mulberry32(5));
    const a = renderHook(() => useSettings());
    act(() => a.result.current.persistGame({ match, hand, dealSeed: 5 }));
    a.unmount();
    const b = renderHook(() => useSettings());
    expect(b.result.current.initialGame).toEqual({ match, hand, dealSeed: 5 });
    act(() => b.result.current.clearGame());
    b.unmount();
    const c = renderHook(() => useSettings());
    expect(c.result.current.initialGame).toBeNull();
    expect(c.result.current.settings).toEqual(DEFAULT_SETTINGS);
  });
});

describe('the keyboard path', () => {
  it('a playable card is a focusable button that plays on Enter and on Space', () => {
    const state = dealHand(whist, makeMatch(whist), mulberry32(1));
    if (state.phase.kind !== 'playing') throw new Error('expected play');
    const seat = state.phase.currentPlayer;
    const onPlay = vi.fn();
    render(<HandFan def={whist} state={state} enabled onPlay={onPlay} viewerSeat={seat} />);
    const cards = screen.getAllByRole('button');
    expect(cards.length).toBeGreaterThan(0);
    expect(cards.every((c) => c.tabIndex === 0)).toBe(true);
    fireEvent.keyDown(cards[0]!, { key: 'Enter' });
    fireEvent.keyDown(cards[0]!, { key: ' ' });
    fireEvent.keyDown(cards[0]!, { key: 'a' });
    expect(onPlay).toHaveBeenCalledTimes(2);
  });

  it('the pass picker selects three cards from the keyboard and commits them', () => {
    const state = dealHand(hearts, makeMatch(hearts), mulberry32(2));
    const onCommit = vi.fn();
    render(<PassPicker def={hearts} state={state} onCommit={onCommit} receiverName="West" viewerSeat={0} />);
    const group = screen.getByRole('group', { name: /^Pass 3 cards/ });
    const cards = within(group).getAllByRole('button').filter((b) => b.tabIndex === 0);
    for (const card of cards.slice(0, 3)) fireEvent.keyDown(card, { key: 'Enter' });
    expect(screen.getByText('3 of 3 chosen')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'commit' }));
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect((onCommit.mock.calls[0]![0] as readonly Card[]).length).toBe(3);
  });

  it('the bid picker is buttons; the hook-forbidden bid is disabled', () => {
    const onPick = vi.fn();
    render(<BidPicker maxBid={7} hookForbidden={2} onPick={onPick} />);
    const forbidden = screen.getByRole('button', { name: 'Bid 2 (forbidden by hook rule)' }) as HTMLButtonElement;
    expect(forbidden.disabled).toBe(true);
    const three = screen.getByRole('button', { name: 'Bid 3' });
    three.focus();
    expect(document.activeElement).toBe(three);
    fireEvent.click(three);
    expect(onPick).toHaveBeenCalledWith(3);
    // An Oh Hell deal really does offer 0 … hand size.
    const deal = dealHand(ohHell, makeMatch(ohHell), mulberry32(1));
    expect(ohHell.bidding!.maxBid(deal.hands[0].length)).toBe(deal.hands[0].length);
  });
});

describe('<StrictMode><App/></StrictMode>', () => {
  it('mounts, deals, and a double effect run leaves one table', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
    await act(async () => {});
    expect(screen.getByRole('heading', { name: 'Trystero' })).toBeTruthy();
    expect(screen.getAllByRole('dialog')).toHaveLength(1); // the Welcome splash, once
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getAllByLabelText(/^Your hand: \d+ cards$/)).toHaveLength(1);
    expect(console.error).not.toHaveBeenCalled();
  });
});
