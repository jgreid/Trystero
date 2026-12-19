// Rivals (3.1 redesign "moments"): the bots keep their names from visit to visit and
// each keeps a record against the one human (data/rivals.ts): wins and losses
// by finishing position, a bot partner left out, hot-seat matches not counted,
// and low-score games (Hearts) read the right way round.

import { beforeEach, describe, expect, it } from 'vitest';
import { GAMES } from '../../src/games/index.js';
import { type FinishedMatch, ownRecord, portraitHue, recordAgainst, recordMatch, recordWords, rivalNames, rivalryMoment, rivalryWords, scoreToSettle } from '../../src/ui/data/rivals.js';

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
  it('keeps the same four names between visits', () => {
    const first = rivalNames(() => ['A', 'B', 'C', 'D']);
    expect(rivalNames(() => ['E', 'F', 'G', 'H'])).toEqual(first);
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
    expect(recordAgainst('Katje', 'whist')).toEqual({ wins: 0, losses: 1, ties: 0, run: -1 });
    expect(recordAgainst('Vibe', 'whist')).toEqual({ wins: 1, losses: 0, ties: 0, run: 1 });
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

// Rivalries (4.9): the run a record keeps, the standing in words, the one thing a
// finished match changed, and the one score the home page says there is to settle.
describe('rivalries', () => {
  // Cut-throat Whist, high score wins: you (seat 0) against Katje alone decides `katje`; the others trail both.
  const whist = (katje: 'beats' | 'loses'): FinishedMatch => ({
    gameId: 'whist',
    def: GAMES.cutthroatWhist,
    playerNames: NAMES,
    seats: BOTS,
    scores: katje === 'beats' ? [20, 30, 5, 5] : [30, 20, 5, 5],
    winners: katje === 'beats' ? [1] : [0],
  });
  const play = (...results: ('beats' | 'loses')[]) => results.forEach((r) => recordMatch(whist(r)));

  it('keeps the run in hand, which a result the other way starts again', () => {
    play('beats', 'beats');
    expect(recordAgainst('Katje', 'whist')).toEqual({ wins: 0, losses: 2, ties: 0, run: -2 });
    play('loses');
    expect(recordAgainst('Katje', 'whist').run).toBe(1);
    recordMatch({ ...whist('loses'), scores: [20, 20, 5, 5], winners: null });
    expect(recordAgainst('Katje', 'whist')).toEqual({ wins: 1, losses: 2, ties: 1, run: 0 });
  });

  it('reads a record kept before 4.9, which has no run', () => {
    store.set('trystero:rivals:v1', JSON.stringify({ records: { Katje: { whist: { wins: 2, losses: 2, ties: 0 } } } }));
    expect(rivalryWords('Katje', recordAgainst('Katje', 'whist'))).toBe('Level at 2 all');
    play('loses');
    expect(recordAgainst('Katje', 'whist')).toEqual({ wins: 3, losses: 2, ties: 0, run: 1 });
  });

  it('says who leads and the run of two or more, from your side', () => {
    expect(rivalryWords('Katje', { wins: 0, losses: 0, ties: 0 })).toBeNull();
    expect(rivalryWords('Katje', { wins: 5, losses: 3, ties: 0, run: 2 })).toBe('You lead 5–3 · you won the last 2');
    expect(rivalryWords('Katje', { wins: 2, losses: 4, ties: 1, run: -3 })).toBe('Katje leads 4–2 · 1 tied · you lost the last 3');
    expect(rivalryWords('Katje', { wins: 3, losses: 3, ties: 0, run: 1 })).toBe('Level at 3 all');
  });

  it('finds no news in a first meeting', () => {
    expect(rivalryMoment(whist('loses'))).toBeNull();
    expect(rivalryMoment(whist('beats'))).toBeNull();
  });

  it('names a first win, and what it took', () => {
    play('beats', 'beats', 'beats');
    expect(rivalryMoment(whist('beats'))).toBe('Katje has beaten you 4 in a row.');
    expect(rivalryMoment(whist('loses'))).toBe('Your first win over Katje, after 3 losses.');
  });

  it('names a run ended, the scores drawn level and the lead changing hands', () => {
    play('beats', 'loses', 'beats', 'beats'); // 1-3, Katje on a run of 2
    expect(rivalryMoment(whist('loses'))).toBe("That ends Katje's run of 2 over you.");
    play('loses'); // 2-3
    expect(rivalryMoment(whist('loses'))).toBe('You are level with Katje at 3 all.');
    play('loses'); // 3-3
    expect(rivalryMoment(whist('loses'))).toBe('You lead Katje 4–3 now.');
    expect(rivalryMoment(whist('beats'))).toBe('Katje leads you 4–3 now.');
    play('loses', 'loses'); // 5-3, your run of 4
    expect(rivalryMoment(whist('loses'))).toBe('That is 5 in a row over Katje.');
    expect(rivalryMoment(whist('beats'))).toBe('Katje ends your run of 4.');
  });

  it('says nothing of a match two people played, and does not file what it reads', () => {
    expect(rivalryMoment({ ...whist('beats'), seats: ['human', 'tactician', 'human', 'tactician'] })).toBeNull();
    play('beats');
    rivalryMoment(whist('loses'));
    expect(recordAgainst('Katje', 'whist')).toEqual({ wins: 0, losses: 1, ties: 0, run: -1 });
  });

  it('picks one score to settle among the regulars at the table: the longest run against you, else a level series', () => {
    store.set('trystero:rivals:v1', JSON.stringify({ names: NAMES }));
    expect(scoreToSettle()).toBeNull();
    play('beats', 'loses', 'beats', 'loses'); // level at 2 all with Katje; 4-0 over the others
    expect(scoreToSettle()).toEqual({ gameId: 'whist', words: 'You and Katje are level at 2 all' });
    recordMatch({ gameId: 'hearts', def: GAMES.hearts, playerNames: NAMES, seats: BOTS, scores: [60, 101, 60, 30], winners: [3] });
    recordMatch({ gameId: 'hearts', def: GAMES.hearts, playerNames: NAMES, seats: BOTS, scores: [60, 101, 60, 30], winners: [3] });
    expect(scoreToSettle()).toEqual({ gameId: 'hearts', words: 'Stray has beaten you 2 in a row' });
    // A regular who has left the table settles nothing.
    store.set('trystero:rivals:v1', JSON.stringify({ ...(JSON.parse(store.get('trystero:rivals:v1')!) as object), names: ['You', 'Katje', 'Vibe', 'Pig'] }));
    expect(scoreToSettle()?.gameId).toBe('whist');
  });
});
