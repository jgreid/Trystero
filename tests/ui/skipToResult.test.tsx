// "Skip to result" for a player knocked out of an elimination game (Knockout
// Whist): `humansAllOut`, useMatch's `fastForward` (no bot delay, hands
// advance on their own, stops on the final hand, ignored while a human is
// still in), and the App banner that offers it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { useMatch } from '../../src/ui/hooks/useMatch.js';
import { humansAllOut } from '../../src/ui/data/handoff.js';
import { App } from '../../src/ui/App.js';
import { DEFAULT_SETTINGS, saveState } from '../../src/ui/data/persistence.js';
import { BOT_SPEED_MS } from '../../src/ui/data/names.js';
import { dealHand, finalizeHand, makeMatch } from '../../src/core/engine.js';
import type { HandState, MatchState } from '../../src/core/types.js';
import { knockoutWhist, whist } from '../../src/games/index.js';
import { knockoutAux, type KnockoutAux } from '../../src/games/knockoutWhist.js';
import { mulberry32 } from '../../src/modules/prng.js';

type Seats = readonly ['human' | 'tactician', 'human' | 'tactician', 'human' | 'tactician', 'human' | 'tactician'];
const HUMAN_OUT: Seats = ['human', 'tactician', 'tactician', 'tactician'];
const BOTS4: Seats = ['tactician', 'tactician', 'tactician', 'tactician'];

/** Hand 3 of a Knockout match with seat 0 already knocked out. */
function seatZeroOut(): { match: MatchState; hand: HandState } {
  const k: KnockoutAux = { ...knockoutAux(undefined), namer: 1, out: [true, false, false, false] };
  const match: MatchState = { ...makeMatch(knockoutWhist), handNumber: 2, dealer: 1, aux: { knockout: k } };
  return { match, hand: dealHand(knockoutWhist, match, mulberry32(11)) };
}

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('humansAllOut', () => {
  const { hand } = seatZeroOut();
  it('is true only when every human seat is out of play', () => {
    expect(hand.seatsInPlay).toEqual([false, true, true, true]);
    expect(humansAllOut(hand, HUMAN_OUT)).toBe(true);
    expect(humansAllOut(hand, ['human', 'human', 'tactician', 'tactician'])).toBe(false);
    expect(humansAllOut(hand, ['tactician', 'human', 'tactician', 'tactician'])).toBe(false);
  });
  it('is false for an all-bot table and for games without elimination', () => {
    expect(humansAllOut(hand, BOTS4)).toBe(false);
    expect(humansAllOut(dealHand(whist, makeMatch(whist), mulberry32(1)), HUMAN_OUT)).toBe(false);
  });
});

describe('useMatch: fastForward', () => {
  const run = (seats: Seats, fastForward: boolean) => {
    const snapshot = seatZeroOut();
    return renderHook(() =>
      useMatch({ def: knockoutWhist, seats, seed: 5, botSpeed: 'slow', pauseOnHandEnd: true, fastForward, snapshot }),
    );
  };

  it('plays the rest out with no delay and stops on the hand that ends the match', async () => {
    vi.useFakeTimers();
    const { result } = run(HUMAN_OUT, true);
    // Zero-delay turns: 1 ms per bot move is plenty for six hands.
    for (let i = 0; i < 400; i++) {
      const { hand, match } = result.current;
      if (hand.phase.kind === 'scoring' && finalizeHand(knockoutWhist, hand, match).winners !== null) break;
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1);
      });
    }
    const { hand, match } = result.current;
    expect(hand.phase.kind).toBe('scoring');
    expect(match.winners).toBeNull(); // the final hand waits for the summary's Continue
    expect(finalizeHand(knockoutWhist, hand, match).winners).not.toBeNull();
  });

  it('keeps the normal pace and the hand-end pause without the request', async () => {
    vi.useFakeTimers();
    const { result } = run(HUMAN_OUT, false);
    const before = result.current.hand;
    const startHand = before.handNumber;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(BOT_SPEED_MS.slow - 50);
    });
    expect(result.current.hand).toBe(before);
    // A whole hand later it waits at scoring rather than dealing the next one.
    for (let i = 0; i < 200; i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1_000);
      });
    }
    expect(result.current.hand.handNumber).toBe(startHand);
    expect(result.current.hand.phase.kind).toBe('scoring');
  });

  it('is ignored while a human seat is still in play', async () => {
    vi.useFakeTimers();
    const { result } = run(['tactician', 'human', 'tactician', 'tactician'], true);
    const before = result.current.hand;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(BOT_SPEED_MS.slow - 50);
    });
    expect(result.current.hand).toBe(before);
  });
});

describe('App: the skip-to-result banner', () => {
  it('offers the skip to a knocked-out player and ends on the game-over summary', { timeout: 20_000 }, async () => {
    const snap = seatZeroOut();
    saveState({
      version: 1,
      settings: { ...DEFAULT_SETTINGS, gameId: 'knockoutWhist', seats: [...HUMAN_OUT], showBotSpeech: false },
      game: snap,
    });
    render(<App />);
    const skip = await screen.findByRole('button', { name: 'skip to result' });
    expect(screen.getByText(/You're out/)).toBeTruthy();
    fireEvent.click(skip);
    expect(screen.queryByRole('button', { name: 'skip to result' })).toBeNull();
    // Real timers: zero-delay bot turns and the 1.4 s hold on the last trick.
    const dialog = await screen.findByRole('dialog', {}, { timeout: 10_000 });
    expect(dialog.textContent ?? '').toMatch(/wins|won|game over/i);
  });
});

