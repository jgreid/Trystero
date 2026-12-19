// The sound set (4.9): which sounds a change at the table calls for
// (data/tableSounds.ts: a card landing, a trick to your side or against you,
// the turn coming to you, in that order and never two of the first three),
// and the sounds themselves (data/sounds.ts): soft, short, made from notes
// here with no recording, and silent rather than broken where there is no audio.

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HandState, SeatIndex } from '../../src/core/types.js';
import { SOUNDS, play, playAll, soundLength, type SoundName } from '../../src/ui/data/sounds.js';
import { tableSounds } from '../../src/ui/data/tableSounds.js';

const PAIRS = [[0, 2], [1, 3]] as const;

/** A hand with `done` finished tricks (each won by the seat given) and `down` cards in the trick in play. */
const hand = (done: readonly SeatIndex[], down: number, handNumber = 1): HandState =>
  ({
    handNumber,
    completedTricks: done.map((winner) => ({ winner, plays: [0, 1, 2, 3].map((seat) => ({ seat })) })),
    phase: { kind: 'playing', trick: { plays: Array.from({ length: down }, (_, seat) => ({ seat })) } },
  }) as unknown as HandState;

const view = (activeSeat: SeatIndex | null, over: { partnerships?: typeof PAIRS; coop?: boolean } = {}) => ({ viewerSeat: 0 as SeatIndex, activeSeat, ...over });

describe('what the table says in sound', () => {
  it('a card landing is a tap, and the tick follows when it leaves the turn with you', () => {
    expect(tableSounds(hand([], 1), hand([], 2), view(2))).toEqual(['card']);
    expect(tableSounds(hand([], 2), hand([], 3), view(0))).toEqual(['card', 'turn']);
  });

  it('a finished trick is yours or theirs, not a tap as well', () => {
    expect(tableSounds(hand([], 3), hand([1], 0), view(1))).toEqual(['theirs']);
    expect(tableSounds(hand([], 3), hand([0], 0), view(0))).toEqual(['ours', 'turn']);
  });

  it("a partner's trick is your side's; without partners it is not", () => {
    expect(tableSounds(hand([], 3), hand([2], 0), view(2, { partnerships: PAIRS }))).toEqual(['ours']);
    expect(tableSounds(hand([], 3), hand([2], 0), view(2))).toEqual(['theirs']);
  });

  it('a table of one side has no trick won or lost: the last card is a card', () => {
    expect(tableSounds(hand([], 3), hand([2], 0), view(2, { coop: true }))).toEqual(['card']);
  });

  it('a take-back and a new deal are not cards landing', () => {
    expect(tableSounds(hand([], 3), hand([], 2), view(0))).toEqual(['turn']);
    expect(tableSounds(hand([0, 1], 3, 1), hand([], 0, 2), view(3))).toEqual([]);
    expect(tableSounds(hand([], 0, 1), hand([], 1, 2), view(3))).toEqual([]);
  });

  it('a table first shown says only whose turn it is', () => {
    expect(tableSounds(null, hand([1], 2), view(0))).toEqual(['turn']);
    expect(tableSounds(null, hand([1], 2), view(3))).toEqual([]);
  });

  it('the same hand shown again (a setting changed) says nothing', () => {
    const h = hand([], 2);
    expect(tableSounds(h, h, view(0))).toEqual([]);
  });
});

describe('the sounds themselves', () => {
  const names = Object.keys(SOUNDS) as SoundName[];

  it('nothing is louder than the your-turn tick, and a card is the quietest', () => {
    const peak = (n: SoundName) => Math.max(...SOUNDS[n].map((x) => x.gain));
    for (const n of names) expect(peak(n)).toBeLessThanOrEqual(peak('turn'));
    for (const n of names) expect(peak('card')).toBeLessThanOrEqual(peak(n));
  });

  it('what is heard during play is over in a third of a second; a match ending in one', () => {
    for (const n of ['turn', 'card', 'ours', 'theirs'] as const) expect(soundLength(n)).toBeLessThanOrEqual(0.34);
    for (const n of ['won', 'lost'] as const) expect(soundLength(n)).toBeLessThanOrEqual(1);
  });

  it('a trick for you rises and a trick against you does not', () => {
    expect(SOUNDS.ours.at(-1)!.hz).toBeGreaterThan(SOUNDS.ours[0]!.hz);
    expect(SOUNDS.theirs[0]!.to!).toBeLessThan(SOUNDS.theirs[0]!.hz);
    expect(SOUNDS.theirs[0]!.hz).toBeLessThan(SOUNDS.ours[0]!.hz);
  });

  afterEach(() => vi.unstubAllGlobals());

  it('is silent, not broken, where there is no audio', () => {
    vi.stubGlobal('AudioContext', undefined);
    expect(() => play('turn')).not.toThrow();
  });

  it('plays one oscillator a note, and a second sound after the first', () => {
    const starts: number[] = [];
    const param = () => ({ setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} });
    class Fake {
      currentTime = 10;
      destination = {};
      resume = () => Promise.resolve();
      createGain = () => ({ gain: param(), connect: () => {} });
      createOscillator = () => ({ type: 'sine', frequency: param(), connect: () => {}, start: (t: number) => void starts.push(t), stop: () => {} });
    }
    vi.stubGlobal('AudioContext', Fake);
    playAll(['ours', 'turn']);
    expect(starts).toHaveLength(SOUNDS.ours.length + SOUNDS.turn.length);
    const second = starts.slice(SOUNDS.ours.length);
    expect(Math.min(...second)).toBeGreaterThan(10 + SOUNDS.ours.at(-1)!.at);
  });
});
