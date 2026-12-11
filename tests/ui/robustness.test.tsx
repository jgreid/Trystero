// V3_HARDENING_PLAN E7 / E11:
//   - a bot that throws, or never answers, cannot wedge the local table: a
//     legal fallback move is played and the App is told (K10);
//   - a per-surface error boundary keeps the rest of the app and offers
//     diagnostics plus a way out;
//   - the Welcome splash stays closed over a resumed match (U10), and a bad
//     invite fragment says so instead of vanishing (U11).

import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { BOT_PREPARE_WATCHDOG_MS, BOT_WATCHDOG_MS, useMatch } from '../../src/ui/hooks/useMatch.js';
import { ErrorBoundary } from '../../src/ui/components/ErrorBoundary.js';
import { App } from '../../src/ui/App.js';
import { DEFAULT_SETTINGS, STORAGE_KEY, saveState } from '../../src/ui/data/persistence.js';
import { installMockWebSocket } from './mockWebSocket.js';
import { BOTS } from '../../src/bots/index.js';
import { applyMove, dealHand, makeMatch } from '../../src/core/engine.js';
import { whist } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import type { BotStrategy } from '../../src/bots/types.js';
import type { SeatIndex } from '../../src/core/types.js';

const BOTS4 = ['random', 'random', 'random', 'random'] as const;
const random = BOTS.random as { -readonly [K in keyof BotStrategy]: BotStrategy[K] };

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('useMatch bot failures (E7)', () => {
  it('a bot that throws plays a legal fallback and reports it', () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(random, 'chooseCard').mockImplementation(() => {
      throw new Error('bot exploded');
    });
    const onBotError = vi.fn();
    const { result } = renderHook(() =>
      useMatch({ def: whist, seats: BOTS4, seed: 5, botSpeed: 'fast', onBotError }),
    );
    const before = result.current.hand;
    expect(before.phase.kind).toBe('playing');
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    expect(onBotError).toHaveBeenCalled();
    expect(onBotError.mock.calls[0]![0]).toMatchObject({ strategyId: 'random', kind: 'threw' });
    // Play moved on: at least one card is on the table or a trick is done.
    const after = result.current.hand;
    expect(after).not.toBe(before);
    expect(after.phase.kind === 'playing' ? after.phase.trick.plays.length : 1).toBeGreaterThan(0);
  });

  it('a bot turn that never lands is retried once, then played by the watchdog', () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    // A lazy engine that never loads: the turn effect waits on it forever.
    // While a load is in flight the watchdog allows BOT_PREPARE_WATCHDOG_MS
    // (a slow phone on a slow network is a wait, not a stall, R20).
    const prepare = vi.fn(() => new Promise<void>(() => {}));
    random.prepare = prepare;
    try {
      const onBotError = vi.fn();
      const { result } = renderHook(() =>
        useMatch({ def: whist, seats: BOTS4, seed: 5, botSpeed: 'fast', onBotError }),
      );
      const before = result.current.hand;
      act(() => {
        vi.advanceTimersByTime(BOT_WATCHDOG_MS + 10);
      });
      // The ordinary budget is not enough to count a load as a stall.
      expect(prepare).toHaveBeenCalledTimes(1);
      act(() => {
        vi.advanceTimersByTime(BOT_PREPARE_WATCHDOG_MS - BOT_WATCHDOG_MS);
      });
      // First strike: the turn is re-scheduled (prepare asked again), no move yet.
      expect(result.current.hand).toBe(before);
      expect(prepare.mock.calls.length).toBeGreaterThan(1);
      expect(onBotError).not.toHaveBeenCalled();
      act(() => {
        vi.advanceTimersByTime(BOT_PREPARE_WATCHDOG_MS + 10);
      });
      expect(onBotError).toHaveBeenCalledWith(expect.objectContaining({ kind: 'stalled' }));
      const after = result.current.hand;
      expect(after.phase.kind === 'playing' && after.phase.trick.plays.length).toBe(1);
    } finally {
      delete random.prepare;
    }
  });
});

describe('the crash screen', () => {
  function Boom(): never {
    throw new Error('render exploded');
  }
  it('offers a plain reload that keeps the saved match (R14)', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload });
    window.localStorage.setItem('trystero:v1', '{"version":1,"settings":{}}');
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );
    fireEvent.click(screen.getByRole('button', { name: /^reload$/i }));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem('trystero:v1')).not.toBeNull();
  });
});

describe('per-surface error boundary (E7)', () => {
  function Boom(): never {
    throw new Error('settings exploded');
  }
  it('shows a compact panel with diagnostics and a way out', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const writeText = vi.fn(async (_text: string) => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const onAction = vi.fn();
    render(
      <ErrorBoundary surface={{ title: 'Settings', actionLabel: 'close', onAction }}>
        <Boom />
      </ErrorBoundary>,
    );
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toMatch(/Settings/);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /copy diagnostics/i }));
    });
    expect(writeText.mock.calls[0]![0]).toMatch(/crash in Settings/);
    expect(writeText.mock.calls[0]![0]).toMatch(/settings exploded/);
    fireEvent.click(screen.getByRole('button', { name: 'close' }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });
});

describe('App: Welcome and invite entry (E11)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  function savedMatch(progress: boolean) {
    const match = makeMatch(whist, { targetScore: 30 });
    let hand = dealHand(whist, match, mulberry32(9));
    if (progress && hand.phase.kind === 'playing') {
      const seat = hand.phase.currentPlayer as SeatIndex;
      hand = applyMove(whist, hand, { kind: 'play', seat, card: whist.legalMoves(hand, seat)[0]! });
    }
    saveState({ version: 1, settings: { ...DEFAULT_SETTINGS, gameId: 'whist' }, game: { match, hand } });
  }

  it('opens the Welcome splash on a fresh visit and over an untouched deal', async () => {
    render(<App />);
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('skips the Welcome splash when a match with progress resumes', async () => {
    savedMatch(true);
    render(<App />);
    expect(screen.queryByRole('dialog')).toBeNull();
    // "change game" in the header still opens it.
    fireEvent.click(screen.getByRole('button', { name: /change game/i }));
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('keeps the splash for a saved deal nobody has played into yet', async () => {
    savedMatch(false);
    render(<App />);
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('says so for a bad invite fragment, strips it, and can be dismissed', async () => {
    window.history.replaceState(null, '', '/#join?ws=not-a-url&game=whist');
    render(<App />);
    await act(async () => {});
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toMatch(/invite link is invalid/i);
    expect(window.location.hash).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'dismiss' }));
    expect(screen.queryByText(/invite link is invalid/i)).toBeNull();
  });

  it("a seat invite asks the friend's name first, saying who invited them, then takes the seat", async () => {
    const restore = installMockWebSocket();
    onTestFinished(restore);
    window.history.replaceState(null, '', `/#join?${new URLSearchParams({ ws: 'wss://w.example/match/hearts/r1/ws', game: 'hearts', from: 'Jeff' }).toString()}`);
    render(<App />);
    await act(async () => {});
    // The card is loaded on demand (4.0: off the solo table's first paint).
    const card = await screen.findByRole('dialog', { name: 'Join a game of Hearts' });
    expect(card.textContent).toContain('Jeff invited you to');
    expect(window.location.hash).toBe('');
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: '  Ben ' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'join the table' }));
    });
    await screen.findByRole('heading', { name: /trystero · remote/i });
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY)!) as { settings: Record<string, unknown> };
    expect(saved.settings).toMatchObject({
      mode: 'remote',
      gameId: 'hearts',
      remoteUrl: 'wss://w.example/match/hearts/r1/ws',
      remoteRole: 'seated',
      remoteName: 'Ben',
    });
  });

  it('"not now" on the join card stays local; a watch link skips the card', async () => {
    const restore = installMockWebSocket();
    onTestFinished(restore);
    window.history.replaceState(null, '', `/#join?${new URLSearchParams({ ws: 'wss://w.example/match/whist/r2/ws', game: 'whist' }).toString()}`);
    const { unmount } = render(<App />);
    await act(async () => {});
    expect((await screen.findByRole('dialog', { name: 'Join a game of Whist' })).textContent).toContain('You are invited to');
    fireEvent.click(screen.getByRole('button', { name: 'not now' }));
    expect(screen.queryByRole('dialog', { name: /Join a game/ })).toBeNull();
    expect(screen.queryByRole('heading', { name: /trystero · remote/i })).toBeNull();
    unmount();
    window.history.replaceState(null, '', `/#join?${new URLSearchParams({ ws: 'wss://w.example/match/whist/r3/ws', game: 'whist', role: 'spectator' }).toString()}`);
    render(<App />);
    await act(async () => {});
    expect(screen.queryByRole('dialog', { name: /Join a game/ })).toBeNull();
    await screen.findByRole('heading', { name: /trystero · remote/i });
  });

  it('says so for an invite naming a game we do not ship', async () => {
    window.history.replaceState(null, '', '/#join?ws=wss%3A%2F%2Fw.example%2Fws&game=canasta');
    render(<App />);
    await act(async () => {});
    expect(screen.getByRole('alert').textContent).toMatch(/invite link is invalid/i);
  });
});
