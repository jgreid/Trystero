// Tests for the worker's pure helpers — the gameById lookup it routes on + the routing path
// regex. The full DO + WS plumbing requires a Workers runtime
// (miniflare / wrangler dev / deployed) and is out of scope here; what
// we CAN gate in unit tests is the type-safety of the boundary that
// rejects bad input before spawning a DO.

import { describe, expect, it } from 'vitest';
import { parseBotCount, parseRules } from '../../worker/src/MatchRoom.js';
// Import the REAL router pattern/parser so drift in the worker's routing is
// caught here instead of silently diverging from a test-local copy.
import { MATCH_PATH_RE, parseMatchPath } from '../../worker/src/app.js';
// The live catalog, so newly-added games (e.g. bridge / bridgeImps) are
// automatically pinned instead of a hardcoded list drifting out of date.
import { GAMES, gameById } from '../../src/games/index.js';

const MATCH_PATH = MATCH_PATH_RE;

describe('worker: gameById', () => {
  it('returns a GameDef for every catalog game id', () => {
    const ids = Object.keys(GAMES);
    expect(ids).toContain('bridge');
    expect(ids).toContain('bridgeImps');
    for (const id of ids) {
      const def = gameById(id);
      expect(def).not.toBeNull();
      expect(def!.id).toBe(id);
    }
  });

  it('returns null for unknown game ids', () => {
    expect(gameById('canasta')).toBeNull();
    expect(gameById('')).toBeNull();
    expect(gameById('../../etc/passwd')).toBeNull();
    // Own keys only: an Object.prototype member is not a game.
    expect(gameById('toString')).toBeNull();
    expect(gameById('__proto__')).toBeNull();
    expect(gameById('constructor')).toBeNull();
  });
});

describe('worker: /match/:gameId/:matchId/ws routing regex', () => {
  it('matches valid routes and extracts gameId + matchId', () => {
    const parsed = parseMatchPath('/match/whist/abc123/ws');
    expect(parsed).toEqual({ gameId: 'whist', matchId: 'abc123' });
  });

  it('parseMatchPath returns null for non-match paths', () => {
    expect(parseMatchPath('/healthz')).toBeNull();
    expect(parseMatchPath('/match/whist/../etc/ws')).toBeNull();
  });

  it('matches alphanumeric, dash, and underscore in match ids', () => {
    expect('/match/wizard/m_1-x9/ws'.match(MATCH_PATH)).not.toBeNull();
  });

  it('rejects routes with path-traversal or query strings inside the regex', () => {
    expect('/match/whist/../etc/ws'.match(MATCH_PATH)).toBeNull();
    expect('/match/whist/abc/extra/ws'.match(MATCH_PATH)).toBeNull();
    expect('/match//abc/ws'.match(MATCH_PATH)).toBeNull();
    expect('/match/whist/abc'.match(MATCH_PATH)).toBeNull();
  });
});

describe('worker: parseBotCount (bot-fill seat reservation)', () => {
  it('parses in-range integers', () => {
    expect(parseBotCount('0')).toBe(0);
    expect(parseBotCount('1')).toBe(1);
    expect(parseBotCount('3')).toBe(3);
  });

  it('clamps out-of-range values', () => {
    expect(parseBotCount('7')).toBe(5); // a table of six has five other chairs
    expect(parseBotCount('-1')).toBe(0);
  });

  it('collapses absent or non-integer input to 0', () => {
    expect(parseBotCount(null)).toBe(0);
    expect(parseBotCount('')).toBe(0);
    expect(parseBotCount('abc')).toBe(0);
    expect(parseBotCount('2.5')).toBe(0);
    expect(parseBotCount('NaN')).toBe(0);
  });
});

describe('worker: parseRules (a room\'s house rules)', () => {
  it('keeps the rules the game declares, in the game\'s order', () => {
    expect(parseRules('underTheRose', 'madeBidFive')).toBe('madeBidFive');
    expect(parseRules('underTheRose', 'madeBidFive,rightCallDouble')).toBe('rightCallDouble,madeBidFive');
  });

  it('is undefined for the game as shipped, an unknown rule or an unknown game', () => {
    expect(parseRules('underTheRose', null)).toBeUndefined();
    expect(parseRules('underTheRose', '')).toBeUndefined();
    expect(parseRules('underTheRose', 'freeAces')).toBeUndefined();
    expect(parseRules('whist', 'madeBidFive')).toBeUndefined();
    expect(parseRules('nope', 'madeBidFive')).toBeUndefined();
  });
});
