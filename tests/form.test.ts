// A regular's worst games (src/bots/form.ts): which kind of regular a name is,
// the games each kind plays a level down, the step on the ladder, and who at a
// table is spared (a person's partner, a seat with no regular's name). Also
// that every listed game exists and has both steps of the ladder under its expert.

import { describe, expect, it } from 'vitest';
import { OFF_GAMES, offGame, playsDown, roleIdOf, stepDown, type RoleId } from '../src/bots/form.js';
import { PYNCHON_NAMES } from '../src/bots/regulars.js';
import { recommendedBot, type Partnerships, type SeatIndex } from '../src/core/types.js';
import { GAMES } from '../src/games/index.js';
import { roleOf } from '../src/wire/regulars.js';

const named = (role: RoleId): string => PYNCHON_NAMES.find((n) => roleIdOf(n) === role)!;
const PAIRS: Partnerships = [
  [0, 2],
  [1, 3],
];
const bots = (...human: number[]) => (seat: SeatIndex): boolean => !human.includes(seat);

describe('the kind of regular a name is', () => {
  it('is the same every time, and every kind sits somewhere in the pool', () => {
    const kinds = new Set(PYNCHON_NAMES.map(roleIdOf));
    expect([...kinds].sort()).toEqual(['bookkeeper', 'gambler', 'host', 'needler', 'philosopher', 'quiet-one']);
    for (const n of PYNCHON_NAMES.slice(0, 40)) expect(roleIdOf(n)).toBe(roleIdOf(n));
  });

  it('is the kind its voice is written for', () => {
    for (const n of PYNCHON_NAMES) expect(roleOf(n).id).toBe(roleIdOf(n));
  });
});

describe('worst games', () => {
  it('lists only games that exist and whose expert has two levels under it', () => {
    for (const games of Object.values(OFF_GAMES)) {
      for (const id of games) {
        const def = GAMES[id as keyof typeof GAMES];
        expect(def, id).toBeDefined();
        expect(stepDown(recommendedBot(def)), id).toBe('tactician');
      }
    }
  });

  it('gives the Host none', () => {
    expect(OFF_GAMES.host).toEqual([]);
    for (const id of Object.keys(GAMES)) expect(offGame(named('host'), id)).toBe(false);
  });

  it('steps down one level and never below the Beginner', () => {
    expect(stepDown('strategist')).toBe('tactician');
    expect(stepDown('forecaster')).toBe('tactician');
    expect(stepDown('tactician')).toBe('novice');
    expect(stepDown('novice')).toBeNull();
    expect(stepDown('random')).toBeNull();
    expect(stepDown('human')).toBeNull();
  });
});

describe('who plays a level down at a table', () => {
  const keeper = named('bookkeeper');
  const host = named('host');

  it('is the regular in its worst game, and nobody in another', () => {
    const names = ['You', keeper, host, host + ' II'];
    expect(playsDown('hearts', names, bots(0), undefined, 1)).toBe(true);
    expect(playsDown('hearts', names, bots(0), undefined, 2)).toBe(false);
    expect(playsDown('spades', names, bots(0), PAIRS, 1)).toBe(false);
    // The person's own seat never does, whatever it is called.
    expect(playsDown('hearts', [keeper, host, host, host], bots(0), undefined, 0)).toBe(false);
  });

  it('spares a bot that partners a person, and not a pair of bots', () => {
    const needler = named('needler');
    const names = ['You', needler, needler, host];
    expect(OFF_GAMES.needler).toContain('whist');
    expect(playsDown('whist', names, bots(0), PAIRS, 2)).toBe(false);
    expect(playsDown('whist', names, bots(0), PAIRS, 1)).toBe(true);
    expect(playsDown('whist', names, bots(0, 3), PAIRS, 1)).toBe(false);
  });

  it('spares a seat with no name: a seeded table, a guided hand', () => {
    expect(playsDown('hearts', undefined, bots(0), undefined, 1)).toBe(false);
    expect(playsDown('hearts', [null, null, null, null], bots(0), undefined, 1)).toBe(false);
  });
});
