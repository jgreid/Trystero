// Take-backs, first slice (the 3.1 redesign plan): useMatch's misclick window.
// After a human's move the next bot waits at least TAKE_BACK_WINDOW_MS, and
// until the next move lands `takeBack()` restores the hand as it was. A move
// that ends the hand is final; `takeBack: false` turns the window off; the
// <TakeBackButton> shows only while a take-back is possible. `takeBack:
// 'solo'` (one human against bots) adds four counted rewinds a hand on the
// human's turn, each to before their last move. A move that showed its mover
// something (a call's answer, a dummy, a kitty) is final either way.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { TAKE_BACK_WINDOW_MS, useMatch } from '../../src/ui/hooks/useMatch.js';
import { TakeBackButton } from '../../src/ui/components/TakeBackButton.js';
import { BOT_SPEED_MS } from '../../src/ui/data/names.js';
import { fallbackMove } from '../../src/core/botMove.js';
import { bridge, underTheRose, whist } from '../../src/games/index.js';
import { applyMove, dealHand, makeMatch } from '../../src/core/engine.js';
import { challengeOpen } from '../../src/core/types.js';
import type { GameDef, HandState } from '../../src/core/types.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { toldMover } from '../../src/wire/view.js';
import { actorOf } from '../../src/sim/runner.js';

const actingSeat = (_def: GameDef, h: HandState) => actorOf(h).seat;

const SEATS = ['human', 'tactician', 'tactician', 'tactician'] as const;

afterEach(() => {
  vi.useRealTimers();
});

type Hook = { current: ReturnType<typeof useMatch> };

/** The phase as a plain string (TS narrows `.kind` across awaits it cannot see through). */
const phaseOf = (r: Hook): string => r.current.hand.phase.kind;

const humanToPlay = (h: HandState): boolean => h.phase.kind === 'playing' && h.phase.currentPlayer === 0;

/** Let the bots play (fast) until it is the human's turn or the hand is over. */
async function untilHumanTurn(result: Hook): Promise<void> {
  for (let i = 0; i < 200 && !humanToPlay(result.current.hand) && result.current.hand.phase.kind !== 'scoring'; i++) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(BOT_SPEED_MS.fast + 1_400);
    });
  }
}

/** The human plays a legal card (the fallback rule: any legal move will do). */
function humanPlays(result: Hook): HandState {
  const before = result.current.hand;
  const move = fallbackMove(whist, before, 0);
  if (move === null) throw new Error('no legal move');
  act(() => {
    expect(result.current.submit(move)).toBe(true);
  });
  return before;
}

describe('take-backs: the misclick window', () => {
  it('right after a human move, the bots wait and takeBack restores the hand', async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useMatch({ def: whist, seats: SEATS, seed: 5, botSpeed: 'fast' }));
    await untilHumanTurn(result);
    const before = humanPlays(result);
    const after = result.current.hand;
    expect(result.current.canTakeBack).toBe(true);
    // A fast bot would answer in BOT_SPEED_MS.fast; the window holds it.
    expect(BOT_SPEED_MS.fast).toBeLessThan(TAKE_BACK_WINDOW_MS);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(TAKE_BACK_WINDOW_MS - 100);
    });
    expect(result.current.hand).toBe(after);
    act(() => result.current.takeBack());
    expect(result.current.hand).toBe(before);
    expect(result.current.canTakeBack).toBe(false);
    expect(humanToPlay(result.current.hand)).toBe(true);
  });

  it('closes once the next player has moved; takeBack is then a no-op', async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useMatch({ def: whist, seats: SEATS, seed: 5, botSpeed: 'fast' }));
    await untilHumanTurn(result);
    humanPlays(result);
    const after = result.current.hand;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(TAKE_BACK_WINDOW_MS + 1_400 + 50);
    });
    expect(result.current.hand).not.toBe(after);
    expect(result.current.canTakeBack).toBe(false);
    const now = result.current.hand;
    act(() => result.current.takeBack());
    expect(result.current.hand).toBe(now);
  });

  it('a move that ends the hand is final', async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() =>
      useMatch({ def: whist, seats: SEATS, seed: 5, botSpeed: 'fast', pauseOnHandEnd: true }),
    );
    let humanEnded = false;
    for (let i = 0; i < 20 && result.current.hand.phase.kind !== 'scoring'; i++) {
      await untilHumanTurn(result);
      if (phaseOf(result) === 'scoring') break;
      humanPlays(result);
      if (phaseOf(result) === 'scoring') {
        humanEnded = true;
        break;
      }
      expect(result.current.canTakeBack).toBe(true);
    }
    expect(result.current.hand.phase.kind).toBe('scoring');
    // Whoever played the last card, nothing can be taken back across the boundary.
    expect(result.current.canTakeBack).toBe(false);
    if (humanEnded) {
      const end = result.current.hand;
      act(() => result.current.takeBack());
      expect(result.current.hand).toBe(end);
    }
  });

  it('takeBack: false keeps the bots at their own pace with no window', async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() =>
      useMatch({ def: whist, seats: SEATS, seed: 5, botSpeed: 'fast', takeBack: false }),
    );
    await untilHumanTurn(result);
    humanPlays(result);
    const after = result.current.hand;
    expect(result.current.canTakeBack).toBe(false);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(BOT_SPEED_MS.fast + 1_400 + 50);
    });
    expect(result.current.hand).not.toBe(after);
  });
});

describe('take-backs: solo against bots (4 a hand)', () => {
  const solo = () => renderHook(() => useMatch({ def: whist, seats: SEATS, seed: 5, botSpeed: 'fast', takeBack: 'solo' }));

  it('on the human\'s next turn, takeBack rewinds past the bots\' moves to before their last card', async () => {
    vi.useFakeTimers();
    const { result } = solo();
    await untilHumanTurn(result);
    expect(result.current.takeBacksLeft).toBe(4);
    // Nothing of theirs to take back yet.
    expect(result.current.canTakeBack).toBe(false);
    const before = humanPlays(result);
    await untilHumanTurn(result);
    expect(result.current.hand).not.toBe(before);
    expect(result.current.takeBackKind).toBe('rewind');
    act(() => result.current.takeBack());
    expect(result.current.hand).toBe(before);
    expect(result.current.takeBacksLeft).toBe(3);
  });

  it('the misclick window stays free; rewinds stop at four a hand', async () => {
    vi.useFakeTimers();
    const { result } = solo();
    await untilHumanTurn(result);
    humanPlays(result);
    expect(result.current.takeBackKind).toBe('window');
    act(() => result.current.takeBack());
    expect(result.current.takeBacksLeft).toBe(4);
    for (let used = 1; used <= 4; used++) {
      humanPlays(result);
      await untilHumanTurn(result);
      expect(result.current.takeBackKind).toBe('rewind');
      act(() => result.current.takeBack());
      expect(result.current.takeBacksLeft).toBe(4 - used);
    }
    humanPlays(result);
    await untilHumanTurn(result);
    expect(result.current.canTakeBack).toBe(false);
  });

  it('remembers only the last four moves, and none from an earlier hand', async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() =>
      useMatch({ def: whist, seats: SEATS, seed: 5, botSpeed: 'fast', takeBack: 'solo', pauseOnHandEnd: true }),
    );
    const befores: HandState[] = [];
    for (let i = 0; i < 6; i++) {
      await untilHumanTurn(result);
      befores.push(humanPlays(result));
    }
    await untilHumanTurn(result);
    for (let i = 0; i < 4; i++) {
      act(() => result.current.takeBack());
      expect(result.current.hand).toBe(befores[befores.length - 1 - i]);
    }
    // Four used: the fifth-from-last move stays played.
    expect(result.current.canTakeBack).toBe(false);
  });
});

describe('<TakeBackButton>', () => {
  it('renders only while a take-back is on offer and calls back on click', () => {
    const onTakeBack = vi.fn();
    const { rerender } = render(<TakeBackButton kind={null} left={null} onTakeBack={onTakeBack} />);
    expect(screen.queryByRole('button', { name: /take back/i })).toBeNull();
    rerender(<TakeBackButton kind="window" left={null} onTakeBack={onTakeBack} />);
    fireEvent.click(screen.getByRole('button', { name: 'Take back your last move' }));
    expect(onTakeBack).toHaveBeenCalledTimes(1);
  });

  it('a solo rewind says how many are left', () => {
    render(<TakeBackButton kind="rewind" left={3} onTakeBack={() => {}} />);
    expect(screen.getByRole('button', { name: 'Take back your last move (3 left this hand)' }).textContent).toBe('Take back · 3 left');
  });
});

describe('take-backs at a hot-seat table', () => {
  it('the next human cannot undo the previous human’s move', () => {
    const { result } = renderHook(() =>
      useMatch({ def: whist, seats: ['human', 'human', 'human', 'human'], seed: 5 }),
    );
    const h = result.current.hand;
    if (h.phase.kind !== 'playing') throw new Error('whist opens in play');
    const move = fallbackMove(whist, h, h.phase.currentPlayer);
    if (move === null) throw new Error('no legal move');
    act(() => {
      expect(result.current.submit(move)).toBe(true);
    });
    expect(result.current.canTakeBack).toBe(false);
  });
});

// A take-back is for a slip of the finger, not for a look: a move that showed
// its mover something stays played, by the window and by a solo rewind alike.
describe('take-backs: a move that showed you something is final', () => {
  const ROSE = ['human', 'tactician', 'tactician', 'tactician'] as const;

  /** Let the bots move until seat 0 may act, in whatever phase. */
  async function untilSeatZero(result: Hook, def: GameDef): Promise<void> {
    for (let i = 0; i < 300 && result.current.hand.phase.kind !== 'scoring' && actingSeat(def, result.current.hand) !== 0; i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(BOT_SPEED_MS.fast + 1_400);
      });
    }
  }

  it('Under the Rose: a call, right or wrong, cannot be taken back to call again', async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useMatch({ def: underTheRose, seats: ROSE, seed: 3, botSpeed: 'fast', takeBack: 'solo', pauseOnHandEnd: true }));
    let called = false;
    for (let i = 0; i < 40 && !called && phaseOf(result) !== 'scoring'; i++) {
      await untilSeatZero(result, underTheRose);
      if (phaseOf(result) === 'scoring') break;
      const hand = result.current.hand;
      const open = challengeOpen(underTheRose, hand, 0);
      if (open) {
        act(() => {
          expect(result.current.submit({ kind: 'challenge', seat: 0, target: open.targets[0]!, bid: 0 })).toBe(true);
        });
        called = true;
        break;
      }
      const move = fallbackMove(underTheRose, hand, 0);
      if (move === null) throw new Error('no legal move');
      act(() => {
        result.current.submit(move);
      });
    }
    expect(called).toBe(true);
    expect(result.current.hand.challenges).toHaveLength(1);
    // Neither the free window nor a counted rewind reaches back past the call.
    expect(result.current.canTakeBack).toBe(false);
    act(() => result.current.takeBack());
    expect(result.current.hand.challenges).toHaveLength(1);
  });

  it('toldMover: a card play tells its player nothing; a dummy laid down by an opening lead does', () => {
    const deal = dealHand(whist, makeMatch(whist), mulberry32(5));
    const leader = actingSeat(whist, deal);
    const lead = fallbackMove(whist, deal, leader)!;
    expect(toldMover(deal, applyMove(whist, deal, lead), leader)).toBe(false);

    // Bridge: pass the auction out to a contract, then the opening lead exposes the dummy to the leader.
    let s = dealHand(bridge, makeMatch(bridge), mulberry32(5));
    s = applyMove(bridge, s, { kind: 'call', seat: actingSeat(bridge, s), call: { kind: 'bid', level: 1, strain: 'notrump' } });
    while (s.phase.kind === 'auction') s = applyMove(bridge, s, { kind: 'call', seat: actingSeat(bridge, s), call: { kind: 'pass' } });
    const opener = actingSeat(bridge, s);
    const after = applyMove(bridge, s, fallbackMove(bridge, s, opener)!);
    expect(after.exposedSeat).not.toBeUndefined();
    expect(toldMover(s, after, opener)).toBe(true);
  });
});
