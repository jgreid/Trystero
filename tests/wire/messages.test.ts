// Wire-message round-trip tests.

import { describe, expect, it } from 'vitest';
import {
  WIRE_VERSION,
  decodeClient,
  decodeServer,
  encodeClient,
  encodeServer,
} from '../../src/wire/index.js';
import type { ClientMessage, ServerMessage } from '../../src/wire/types.js';
import type { SeatIndex } from '../../src/core/types.js';

describe('wire: client message round-trip', () => {
  const seat0 = 0 as SeatIndex;

  it('join → encode → decode', () => {
    const msg: ClientMessage = {
      kind: 'join',
      wireVersion: WIRE_VERSION,
      playerId: 'player-1',
      displayName: 'Alice',
    };
    const result = decodeClient(encodeClient(msg));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toEqual(msg);
  });

  it('move → encode → decode', () => {
    const msg: ClientMessage = {
      kind: 'move',
      playerId: 'player-1',
      seq: 42,
      basedOnStateVersion: 17,
      move: { kind: 'play', seat: seat0, card: { suit: 'clubs', rank: 7, id: 'clubs-7' } },
    };
    const result = decodeClient(encodeClient(msg));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toEqual(msg);
  });

  it('bid move round-trips', () => {
    const msg: ClientMessage = {
      kind: 'move',
      playerId: 'p2',
      seq: 1,
      basedOnStateVersion: 0,
      move: { kind: 'bid', seat: 2 as SeatIndex, bid: 4 },
    };
    const result = decodeClient(encodeClient(msg));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toEqual(msg);
  });

  it('ping round-trips', () => {
    const msg: ClientMessage = {
      kind: 'ping',
      playerId: 'p1',
      timestamp: 1234567890,
    };
    const result = decodeClient(encodeClient(msg));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toEqual(msg);
  });
});

describe('wire: server message round-trip', () => {
  it('welcome round-trips', () => {
    const msg: ServerMessage = {
      kind: 'welcome',
      wireVersion: WIRE_VERSION,
      seat: 0 as SeatIndex,
      playerId: 'p1',
      stateVersion: 0,
      resumed: false,
      match: {
        defId: 'whist',
        targetScore: 30,
        cumulativeScores: [0, 0, 0, 0],
        handNumber: 0,
        dealer: 0 as SeatIndex,
        winners: null,
      },
      view: null,
    };
    const result = decodeServer(encodeServer(msg));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toEqual(msg);
  });

  it('error round-trips', () => {
    const msg: ServerMessage = {
      kind: 'error',
      code: 'not-your-turn',
      message: 'play: out of turn (expected 2)',
      seq: 5,
    };
    const result = decodeServer(encodeServer(msg));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toEqual(msg);
  });

  it('matchOver round-trips', () => {
    const msg: ServerMessage = {
      kind: 'matchOver',
      winners: [0 as SeatIndex, 2 as SeatIndex],
      finalScores: [30, 15, 30, 5],
      reason: 'complete',
    };
    const result = decodeServer(encodeServer(msg));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toEqual(msg);
  });
});

describe('wire: version negotiation', () => {
  it('rejects join with wrong wireVersion', () => {
    const raw = JSON.stringify({
      kind: 'join',
      wireVersion: 999,
      playerId: 'p1',
    });
    const result = decodeClient(raw);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('wire-version-mismatch');
  });

  it('rejects welcome with wrong wireVersion', () => {
    const raw = JSON.stringify({
      kind: 'welcome',
      wireVersion: 0,
      seat: 0,
      playerId: 'p1',
      stateVersion: 0,
      resumed: false,
      match: {
        defId: 'whist',
        targetScore: 30,
        cumulativeScores: [0, 0, 0, 0],
        handNumber: 0,
        dealer: 0,
        winners: null,
      },
      view: null,
    });
    const result = decodeServer(raw);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('wire-version-mismatch');
  });

  it('non-join client messages bypass version check (post-handshake)', () => {
    const raw = JSON.stringify({
      kind: 'ping',
      playerId: 'p1',
      timestamp: 123,
    });
    const result = decodeClient(raw);
    expect(result.ok).toBe(true);
  });
});

describe('wire: malformed input', () => {
  it('rejects non-JSON', () => {
    const result = decodeClient('not json');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('parse');
  });

  it('rejects JSON without kind', () => {
    const result = decodeClient(JSON.stringify({ foo: 'bar' }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('shape');
  });

  it('rejects JSON array (not an object)', () => {
    const result = decodeClient(JSON.stringify([]));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('shape');
  });
});
