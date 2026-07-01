// Tests for the worker's pure helpers — gameDefForId + the routing path
// regex. The full DO + WS plumbing requires a Workers runtime
// (miniflare / wrangler dev / deployed) and is out of scope here; what
// we CAN gate in unit tests is the type-safety of the boundary that
// rejects bad input before spawning a DO.

import { describe, expect, it } from 'vitest';
import { gameDefForId } from '../../worker/src/MatchRoom.js';
// Import the REAL router pattern/parser so drift in the worker's routing is
// caught here instead of silently diverging from a test-local copy.
import { MATCH_PATH_RE, parseMatchPath } from '../../worker/src/index.js';
// The live catalog, so newly-added games (e.g. bridge / bridgeImps) are
// automatically pinned instead of a hardcoded list drifting out of date.
import { GAMES } from '../../src/games/index.js';

const MATCH_PATH = MATCH_PATH_RE;

describe('worker: gameDefForId', () => {
  it('returns a GameDef for every catalog game id', () => {
    const ids = Object.keys(GAMES);
    expect(ids).toContain('bridge');
    expect(ids).toContain('bridgeImps');
    for (const id of ids) {
      const def = gameDefForId(id);
      expect(def).not.toBeNull();
      expect(def!.id).toBe(id);
    }
  });

  it('returns null for unknown game ids', () => {
    expect(gameDefForId('euchre')).toBeNull();
    expect(gameDefForId('')).toBeNull();
    expect(gameDefForId('../../etc/passwd')).toBeNull();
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
