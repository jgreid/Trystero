// Rivals (3.1 redesign "moments"): the bots keep their names from visit to visit and
// each keeps a record against the one human (data/rivals.ts): wins and losses
// by finishing position, a bot partner left out, hot-seat matches not counted,
// and low-score games (Hearts) read the right way round.

import { beforeEach, describe, expect, it } from 'vitest';
import { GAMES } from '../../src/games/index.js';
import { newRivals, ownRecord, portraitHue, recordAgainst, recordMatch, recordWords, rivalNames } from '../../src/ui/data/rivals.js';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  globalThis.localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: () => null,
    length: 0,
  } as Storage;
});

const NAMES = ['You', 'Katje', 'Vibe', 'Stray'] as const;
const BOTS = ['human', 'tactician', 'tactician', 'tactician'] as const;

describe('rivalNames', () => {
  it('keeps the same four names until new rivals are drawn', () => {
    const first = rivalNames(() => ['A', 'B', 'C', 'D']);
    expect(rivalNames(() => ['E', 'F', 'G', 'H'])).toEqual(first);
    expect(newRivals(() => ['E', 'F', 'G', 'H'])).toEqual(['E', 'F', 'G', 'H']);
    expect(rivalNames()).toEqual(['E', 'F', 'G', 'H']);
  });

  it('draws new names when the saved ones are damaged', () => {
    store.set('trystero:rivals:v1', '{"names":["A","A","B","C"]}');
    expect(rivalNames(() => ['P', 'Q', 'R', 'S'])).toEqual(['P', 'Q', 'R', 'S']);
    store.set('trystero:rivals:v1', 'not json');
    expect(rivalNames(() => ['W', 'X', 'Y', 'Z'])).toEqual(['W', 'X', 'Y', 'Z']);
  });
});

describe('recordMatch', () => {
  it('a win against everyone behind you, a loss against whoever beat you', () => {
    recordMatch({ gameId: 'whist', def: GAMES.cutthroatWhist, playerNames: NAMES, seats: BOTS, scores: [20, 30, 10, 10], winners: [1] });
    expect(recordAgainst('Katje', 'whist')).toEqual({ wins: 0, losses: 1, ties: 0 });
    expect(recordAgainst('Vibe', 'whist')).toEqual({ wins: 1, losses: 0, ties: 0 });
    recordMatch({ gameId: 'whist', def: GAMES.cutthroatWhist, playerNames: NAMES, seats: BOTS, scores: [30, 10, 10, 10], winners: [0] });
    expect(recordWords(recordAgainst('Katje', 'whist'))).toBe('1 win, 1 loss');
    expect(recordAgainst('Katje')).toEqual({ wins: 1, losses: 1, ties: 0 });
    expect(recordAgainst('Katje', 'hearts')).toEqual({ wins: 0, losses: 0, ties: 0 });
  });

  it('low score wins in Hearts; a bot partner is left out; hot-seat is not counted', () => {
    recordMatch({ gameId: 'hearts', def: GAMES.hearts, playerNames: NAMES, seats: BOTS, scores: [40, 101, 60, 30], winners: [3] });
    expect(recordAgainst('Vibe', 'hearts').wins).toBe(1);
    expect(recordAgainst('Stray', 'hearts').losses).toBe(1);
    expect(recordAgainst('Katje', 'hearts').wins).toBe(1);

    recordMatch({ gameId: 'spades', def: GAMES.spades, playerNames: NAMES, seats: BOTS, scores: [500, 300, 500, 300], winners: [0, 2] });
    expect(recordAgainst('Vibe', 'spades')).toEqual({ wins: 0, losses: 0, ties: 0 }); // partner
    expect(recordAgainst('Katje', 'spades').wins).toBe(1);

    recordMatch({ gameId: 'ohHell', def: GAMES.ohHell, playerNames: ['P1', 'Katje', 'P2', 'Stray'], seats: ['human', 'tactician', 'human', 'tactician'], scores: [1, 2, 3, 4], winners: [3] });
    expect(recordAgainst('Katje', 'ohHell')).toEqual({ wins: 0, losses: 0, ties: 0 });
  });
});

describe('your own record at a game', () => {
  it('counts a match won, lost or tied by the one human; a partner shares the win', () => {
    expect(ownRecord('whist')).toEqual({ wins: 0, losses: 0, ties: 0 });
    recordMatch({ gameId: 'whist', def: GAMES.cutthroatWhist, playerNames: NAMES, seats: BOTS, scores: [20, 30, 10, 10], winners: [1] });
    recordMatch({ gameId: 'whist', def: GAMES.cutthroatWhist, playerNames: NAMES, seats: BOTS, scores: [30, 10, 10, 10], winners: [0] });
    recordMatch({ gameId: 'whist', def: GAMES.cutthroatWhist, playerNames: NAMES, seats: BOTS, scores: [10, 10, 10, 10], winners: null });
    expect(ownRecord('whist')).toEqual({ wins: 1, losses: 1, ties: 1 });
    recordMatch({ gameId: 'spades', def: GAMES.spades, playerNames: NAMES, seats: BOTS, scores: [500, 300, 500, 300], winners: [0, 2] });
    expect(ownRecord('spades')).toEqual({ wins: 1, losses: 0, ties: 0 });
    expect(ownRecord('hearts')).toEqual({ wins: 0, losses: 0, ties: 0 });
    // Hot-seat (two humans) is nobody's record.
    recordMatch({ gameId: 'ohHell', def: GAMES.ohHell, playerNames: NAMES, seats: ['human', 'tactician', 'human', 'tactician'], scores: [1, 2, 3, 4], winners: [0] });
    expect(ownRecord('ohHell')).toEqual({ wins: 0, losses: 0, ties: 0 });
  });
});

describe('words and portraits', () => {
  it('says nothing before the first match; a portrait colour is stable per name', () => {
    expect(recordWords({ wins: 0, losses: 0, ties: 0 })).toBeNull();
    expect(recordWords({ wins: 2, losses: 0, ties: 1 })).toBe('2 wins, 0 losses, 1 tie');
    expect(portraitHue('Katje')).toBe(portraitHue('Katje'));
    expect(portraitHue('Katje')).not.toBe(portraitHue('Vibe'));
  });
});
