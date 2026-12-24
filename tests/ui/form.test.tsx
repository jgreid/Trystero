// A regular in one of its worst games at the player's own table (bots/form.ts):
// useMatch asks the bot one level below the seat's for that seat's moves, the
// seat is still reported under its own level, and the other seats are untouched.
// Also the Coach's name read on its own (data/coachName.ts).

import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { BotRunner } from '../../src/ui/data/botRunner.js';
import { coachName, REGULARS_KEY } from '../../src/ui/data/coachName.js';
import { useMatch } from '../../src/ui/hooks/useMatch.js';
import { whist } from '../../src/games/index.js';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('a seat that plays a level down', () => {
  it('asks the bot below its own, and only that seat does', async () => {
    const asked = new Map<number, Set<string>>();
    const choose = BotRunner.prototype.choose;
    vi.spyOn(BotRunner.prototype, 'choose').mockImplementation(function (this: BotRunner, req) {
      asked.set(req.seat, (asked.get(req.seat) ?? new Set()).add(req.strategyId));
      return choose.call(this, req);
    });
    vi.useFakeTimers();
    const onBotMove = vi.fn();
    const { result } = renderHook(() =>
      useMatch({ def: whist, seats: ['forecaster', 'forecaster', 'tactician', 'novice'], seed: 5, botSpeed: 'fast', offSeats: [false, true, true, true], onBotMove }),
    );
    for (let i = 0; i < 40 && result.current.hand.completedTricks.length === 0; i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(500);
      });
    }
    expect(result.current.hand.completedTricks).toHaveLength(1);
    expect([...asked.get(0)!]).toEqual(['forecaster']);
    expect([...asked.get(1)!]).toEqual(['tactician']);
    expect([...asked.get(2)!]).toEqual(['novice']);
    // The Beginner has no level below it.
    expect([...asked.get(3)!]).toEqual(['novice']);
    // The seat is still called by the level the player set.
    const reported = new Map(onBotMove.mock.calls.map(([m]) => [(m as { seat: number }).seat, (m as { strategyId: string }).strategyId]));
    expect(reported.get(1)).toBe('forecaster');
    expect(reported.get(2)).toBe('tactician');
  });
});

describe('the Coach’s name', () => {
  it('is read from the regulars’ storage, and is nothing when there is none or the storage is damaged', () => {
    expect(coachName()).toBeUndefined();
    localStorage.setItem(REGULARS_KEY, JSON.stringify({ coach: 'Pig Bodine' }));
    expect(coachName()).toBe('Pig Bodine');
    localStorage.setItem(REGULARS_KEY, JSON.stringify({ coach: 7 }));
    expect(coachName()).toBeUndefined();
    localStorage.setItem(REGULARS_KEY, '{not json');
    expect(coachName()).toBeUndefined();
  });
});
