// Zod schema validation tests.
//
// Two contracts:
//   1. Strict validation of ClientMessage (untrusted input). Every field of
//      every kind is checked; tampered or out-of-range fields → ok=false.
//   2. Shape-only validation of ServerMessage. Top-level fields are typed
//      (`kind`, `wireVersion` on welcome, etc.) but `view` is `unknown`
//      so the wire decoder can't drift into impossible-to-construct shapes
//      when the projection changes.

import { describe, expect, it } from 'vitest';
import {
  parseClientMessage,
  parseServerMessage,
} from '../../src/wire/schema.js';
import { MAX_IDENTITY_LENGTH, WIRE_VERSION } from '../../src/wire/types.js';

describe('zod schema: ClientMessage strict validation', () => {
  it('accepts well-formed join', () => {
    const r = parseClientMessage({
      kind: 'join',
      wireVersion: WIRE_VERSION,
      playerId: 'p1',
      displayName: 'Alice',
    });
    expect(r.ok).toBe(true);
  });

  it('accepts well-formed rejoin', () => {
    const r = parseClientMessage({
      kind: 'rejoin',
      wireVersion: WIRE_VERSION,
      playerId: 'p1',
      lastStateVersion: 42,
    });
    expect(r.ok).toBe(true);
  });

  it('accepts well-formed spectate', () => {
    const r = parseClientMessage({
      kind: 'spectate',
      wireVersion: WIRE_VERSION,
      playerId: 'watcher-1',
    });
    expect(r.ok).toBe(true);
  });

  it('rejects join with negative wireVersion via shape', () => {
    const r = parseClientMessage({
      kind: 'join',
      wireVersion: 1.5,
      playerId: 'p1',
    });
    // 1.5 is not an int → shape rejection BEFORE the version negotiation gate.
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('shape');
  });

  it('flags handshake messages with mismatched wireVersion', () => {
    for (const kind of ['join', 'rejoin', 'spectate'] as const) {
      const payload: Record<string, unknown> = {
        kind,
        wireVersion: 999,
        playerId: 'p',
      };
      if (kind === 'rejoin') payload.lastStateVersion = 0;
      const r = parseClientMessage(payload);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.code).toBe('wire-version-mismatch');
    }
  });

  it('rejects move with bid out of range (negative)', () => {
    const r = parseClientMessage({
      kind: 'move',
      playerId: 'p1',
      seq: 0,
      basedOnStateVersion: 0,
      move: { kind: 'bid', seat: 0, bid: -1 },
    });
    expect(r.ok).toBe(false);
  });

  it('rejects move with non-seat-index seat', () => {
    const r = parseClientMessage({
      kind: 'move',
      playerId: 'p1',
      seq: 0,
      basedOnStateVersion: 0,
      move: { kind: 'play', seat: 7, card: { suit: 'clubs', rank: 2, id: 'clubs-2' } },
    });
    expect(r.ok).toBe(false);
  });

  it('rejects move with unknown suit', () => {
    const r = parseClientMessage({
      kind: 'move',
      playerId: 'p1',
      seq: 0,
      basedOnStateVersion: 0,
      move: { kind: 'play', seat: 0, card: { suit: 'hot', rank: 2, id: 'x' } },
    });
    expect(r.ok).toBe(false);
  });

  it('rejects move with empty playerId', () => {
    const r = parseClientMessage({
      kind: 'move',
      playerId: '',
      seq: 0,
      basedOnStateVersion: 0,
      move: { kind: 'bid', seat: 0, bid: 1 },
    });
    expect(r.ok).toBe(false);
  });

  it('rejects out-of-order seq (negative)', () => {
    const r = parseClientMessage({
      kind: 'move',
      playerId: 'p1',
      seq: -1,
      basedOnStateVersion: 0,
      move: { kind: 'bid', seat: 0, bid: 1 },
    });
    expect(r.ok).toBe(false);
  });

  it('rejects unknown kind', () => {
    const r = parseClientMessage({ kind: 'evict', playerId: 'p1' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('shape');
  });

  it('rejects null / non-object', () => {
    expect(parseClientMessage(null).ok).toBe(false);
    expect(parseClientMessage(42).ok).toBe(false);
    expect(parseClientMessage('hello').ok).toBe(false);
    expect(parseClientMessage([]).ok).toBe(false);
  });

  it('rejects move with missing fields', () => {
    const r = parseClientMessage({ kind: 'move', playerId: 'p1', seq: 0 });
    expect(r.ok).toBe(false);
  });

  it('strips unknown extra fields (does not reject)', () => {
    // zod defaults to strip unknown keys; we tolerate forward-compat fields
    // rather than rejecting on first sight.
    const r = parseClientMessage({
      kind: 'ping',
      playerId: 'p1',
      timestamp: 1,
      extra: 'something',
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect('extra' in r.value).toBe(false);
  });
});

describe('zod schema: wire v3 client additions', () => {
  it('accepts abandon and rejects it without a playerId', () => {
    expect(parseClientMessage({ kind: 'abandon', playerId: 'p1' }).ok).toBe(true);
    expect(parseClientMessage({ kind: 'abandon' }).ok).toBe(false);
  });

  it('caps playerId and displayName at MAX_IDENTITY_LENGTH', () => {
    const at = 'x'.repeat(MAX_IDENTITY_LENGTH);
    const over = 'x'.repeat(MAX_IDENTITY_LENGTH + 1);
    const join = (playerId: string, displayName?: string) =>
      parseClientMessage({
        kind: 'join',
        wireVersion: WIRE_VERSION,
        playerId,
        ...(displayName !== undefined ? { displayName } : {}),
      });
    expect(join(at).ok).toBe(true);
    expect(join(over).ok).toBe(false);
    expect(join('p1', at).ok).toBe(true);
    expect(join('p1', over).ok).toBe(false);
    expect(parseClientMessage({ kind: 'ping', playerId: over, timestamp: 1 }).ok).toBe(false);
  });

  it('a v2 handshake is a version mismatch', () => {
    const r = parseClientMessage({ kind: 'join', wireVersion: 2, playerId: 'p1' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('wire-version-mismatch');
  });
});

describe('zod schema: wire v8 take-backs', () => {
  it('accepts takeBackRequest and takeBackAnswer; an answer needs a boolean', () => {
    expect(parseClientMessage({ kind: 'takeBackRequest', playerId: 'p1' }).ok).toBe(true);
    expect(parseClientMessage({ kind: 'takeBackAnswer', playerId: 'p1', accept: false }).ok).toBe(true);
    expect(parseClientMessage({ kind: 'takeBackAnswer', playerId: 'p1' }).ok).toBe(false);
    expect(parseClientMessage({ kind: 'takeBackAnswer', playerId: 'p1', accept: 'yes' }).ok).toBe(false);
  });

  it('keeps a state\'s takeBack status (not stripped) and checks its shape', () => {
    const base = {
      kind: 'state',
      stateVersion: 3,
      match: { defId: 'whist', targetScore: 7, cumulativeScores: [0, 0, 0, 0], handNumber: 1, dealer: 0, winners: null },
      view: null,
    };
    const takeBack = { canRequest: [true, false, false, false], left: [3, 4, 4, 4], pending: { from: 0, awaiting: [2], timeoutMs: 9000 } };
    const r = parseServerMessage({ ...base, takeBack });
    expect(r.ok).toBe(true);
    if (r.ok && r.value.kind === 'state') expect(r.value.takeBack).toEqual(takeBack);
    expect(parseServerMessage({ ...base, takeBack: { ...takeBack, left: [-1, 4, 4, 4] } }).ok).toBe(false);
    expect(parseServerMessage({ kind: 'error', code: 'take-back-unavailable', message: 'x' }).ok).toBe(true);
  });

  it('accepts sit and start (wire v14); a sit needs a seat at the table', () => {
    expect(parseClientMessage({ kind: 'sit', playerId: 'p1', seat: 2 }).ok).toBe(true);
    expect(parseClientMessage({ kind: 'sit', playerId: 'p1' }).ok).toBe(false);
    // Chairs 4 and 5 exist at a table of five or six; the server refuses one the table lacks.
    expect(parseClientMessage({ kind: 'sit', playerId: 'p1', seat: 4 }).ok).toBe(true);
    expect(parseClientMessage({ kind: 'sit', playerId: 'p1', seat: 6 }).ok).toBe(false);
    expect(parseClientMessage({ kind: 'start', playerId: 'p1' }).ok).toBe(true);
    expect(parseClientMessage({ kind: 'start' }).ok).toBe(false);
  });

  it('keeps the seating status on a welcome and a state, and knows its two errors', () => {
    const match = { defId: 'whist', targetScore: 7, cumulativeScores: [0, 0, 0, 0], handNumber: 1, dealer: 0, winners: null };
    const seating = { full: true, fill: false };
    const state = parseServerMessage({ kind: 'state', stateVersion: 0, match, view: null, seating });
    expect(state.ok && state.value.kind === 'state' && state.value.seating).toEqual(seating);
    const welcome = parseServerMessage({ kind: 'welcome', wireVersion: 20, seat: 2, playerId: 'p1', stateVersion: 0, resumed: true, match, view: null, seating });
    expect(welcome.ok && welcome.value.kind === 'welcome' && welcome.value.seating).toEqual(seating);
    expect(parseServerMessage({ kind: 'state', stateVersion: 0, match, view: null, seating: { full: 'yes', fill: false } }).ok).toBe(false);
    expect(parseServerMessage({ kind: 'error', code: 'seating-closed', message: 'x' }).ok).toBe(true);
    expect(parseServerMessage({ kind: 'error', code: 'table-not-full', message: 'x' }).ok).toBe(true);
  });
});

describe('zod schema: ServerMessage shape validation', () => {
  it('accepts welcome with seat=null (spectator)', () => {
    const r = parseServerMessage({
      kind: 'welcome',
      wireVersion: WIRE_VERSION,
      seat: null,
      playerId: 'spectator',
      stateVersion: 7,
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
    expect(r.ok).toBe(true);
  });

  it('accepts welcome with resumed=true', () => {
    const r = parseServerMessage({
      kind: 'welcome',
      wireVersion: WIRE_VERSION,
      seat: 2,
      playerId: 'p2',
      stateVersion: 30,
      resumed: true,
      match: {
        defId: 'whist',
        targetScore: 30,
        cumulativeScores: [3, 5, 1, 4],
        handNumber: 2,
        dealer: 1,
        winners: null,
      },
      view: null,
    });
    expect(r.ok).toBe(true);
  });

  it('rejects welcome with wireVersion mismatch', () => {
    const r = parseServerMessage({
      kind: 'welcome',
      wireVersion: 0,
      seat: 0,
      playerId: 'p',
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
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('wire-version-mismatch');
  });

  it('rejects error with unknown code', () => {
    const r = parseServerMessage({
      kind: 'error',
      code: 'made-up-code',
      message: 'oops',
    });
    expect(r.ok).toBe(false);
  });

  it('accepts every defined error code', () => {
    const codes = [
      'wire-version-mismatch',
      'not-your-turn',
      'illegal-move',
      'stale-state',
      'out-of-order-seq',
      'unknown-player',
      'match-not-started',
      'match-over',
      'rejoin-failed',
      'spectate-failed',
      'table-full',
      'role-conflict',
    ] as const;
    for (const code of codes) {
      const r = parseServerMessage({ kind: 'error', code, message: 'x' });
      expect(r.ok).toBe(true);
    }
  });

  it('accepts an abandoned matchOver (empty winners, abandonedBy)', () => {
    const r = parseServerMessage({
      kind: 'matchOver',
      winners: [],
      finalScores: [0, 0, 0, 0],
      reason: 'abandoned',
      abandonedBy: 2,
    });
    expect(r.ok).toBe(true);
  });

  it('wire v3: matchOver needs a reason from the known set', () => {
    const base = { kind: 'matchOver', winners: [0], finalScores: [10, 0, 0, 0] };
    expect(parseServerMessage(base).ok).toBe(false);
    expect(parseServerMessage({ ...base, reason: 'complete' }).ok).toBe(true);
    expect(parseServerMessage({ ...base, reason: 'timeout' }).ok).toBe(false);
  });
});

describe('zod schema: ServerMessage seatNames and rejoin displayName (optional, additive)', () => {
  const state = {
    kind: 'state',
    stateVersion: 3,
    match: { defId: 'whist', targetScore: 7, cumulativeScores: [0, 0, 0, 0], handNumber: 0, dealer: 0, winners: null },
    view: null,
  };
  it('accepts a full seatNames tuple of names and nulls and passes it through', () => {
    const r = parseServerMessage({ ...state, seatNames: ['Ada', null, 'Ben', null] });
    expect(r.ok).toBe(true);
    if (r.ok && r.value.kind === 'state') expect(r.value.seatNames).toEqual(['Ada', null, 'Ben', null]);
  });
  it('is optional: an old server sends no seatNames', () => {
    const r = parseServerMessage(state);
    expect(r.ok).toBe(true);
    if (r.ok && r.value.kind === 'state') expect(r.value.seatNames).toBeUndefined();
  });
  it('rejects a short tuple, a non-string entry and a name over MAX_IDENTITY_LENGTH', () => {
    expect(parseServerMessage({ ...state, seatNames: ['Ada', null, null] }).ok).toBe(false);
    expect(parseServerMessage({ ...state, seatNames: ['Ada', 7, null, null] }).ok).toBe(false);
    expect(parseServerMessage({ ...state, seatNames: ['x'.repeat(MAX_IDENTITY_LENGTH + 1), null, null, null] }).ok).toBe(false);
  });
  it('rejoin takes an optional displayName, capped like join\'s', () => {
    const rejoin = (displayName?: string) => ({
      kind: 'rejoin',
      wireVersion: WIRE_VERSION,
      playerId: 'p',
      lastStateVersion: 0,
      ...(displayName !== undefined ? { displayName } : {}),
    });
    expect(parseClientMessage(rejoin()).ok).toBe(true);
    const named = parseClientMessage(rejoin('Ada'));
    expect(named.ok).toBe(true);
    if (named.ok && named.value.kind === 'rejoin') expect(named.value.displayName).toBe('Ada');
    expect(parseClientMessage(rejoin('x'.repeat(MAX_IDENTITY_LENGTH + 1))).ok).toBe(false);
  });
});

describe('zod schema: ServerMessage presence (optional)', () => {
  const state = {
    kind: 'state',
    stateVersion: 3,
    match: { defId: 'whist', targetScore: 7, cumulativeScores: [0, 0, 0, 0], handNumber: 0, dealer: 0, winners: null },
    view: null,
  };

  it('accepts a full presence tuple and passes it through', () => {
    const r = parseServerMessage({ ...state, presence: ['connected', 'away', 'bot', 'empty'] });
    expect(r.ok).toBe(true);
    if (r.ok && r.value.kind === 'state') {
      expect(r.value.presence).toEqual(['connected', 'away', 'bot', 'empty']);
    }
  });

  it('accepts its absence (a server that predates the field)', () => {
    const r = parseServerMessage(state);
    expect(r.ok).toBe(true);
    if (r.ok && r.value.kind === 'state') expect(r.value.presence).toBeUndefined();
  });

  it('rejects a malformed tuple: wrong length, unknown value', () => {
    expect(parseServerMessage({ ...state, presence: ['connected', 'away', 'bot'] }).ok).toBe(false);
    expect(parseServerMessage({ ...state, presence: ['connected', 'away', 'bot', 'human'] }).ok).toBe(false);
    expect(parseServerMessage({ ...state, presence: 'connected' }).ok).toBe(false);
  });

  it('rides on welcome too', () => {
    const r = parseServerMessage({
      kind: 'welcome',
      wireVersion: WIRE_VERSION,
      seat: 0,
      playerId: 'p',
      stateVersion: 0,
      resumed: false,
      match: state.match,
      view: null,
      presence: ['connected', 'empty', 'empty', 'empty'],
    });
    expect(r.ok).toBe(true);
    if (r.ok && r.value.kind === 'welcome') expect(r.value.presence?.[0]).toBe('connected');
  });
});
