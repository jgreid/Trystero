// Hostile-but-valid moves through the reducer (V3_RELEASE_READINESS §5.3).
//
// tests/engineHardening.test.ts proves the engine canonicalizes a card by its
// id and rejects forged, duplicated and non-integer payloads. This replays
// the same cases through `InProcessServer.handle`, where a real client's
// bytes arrive, and asserts the two things the engine test cannot: the wire
// error code the sender gets (and nothing else), and that no other seat saw
// a push for a rejected move. Every seat is a passive recorder, so the table
// is frozen at the first decision of the deal and each case runs on a fresh
// seeded server.

import { describe, expect, it } from 'vitest';
import { InProcessServer } from '../../src/server/index.js';
import { hearts, ohHell, whist } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { WIRE_VERSION } from '../../src/wire/index.js';
import type { PlayerView, ServerMessage } from '../../src/wire/types.js';
import type { Card, GameDef, Move, SeatIndex, Suit } from '../../src/core/types.js';
import { STANDARD_SUITS } from '../../src/core/types.js';

const playerIds = ['p0', 'p1', 'p2', 'p3'] as const;
type Pid = (typeof playerIds)[number];
const otherSuit = (s: Suit): Suit => STANDARD_SUITS.find((x) => x !== s)!;

interface Table {
  readonly server: InProcessServer;
  /** Every frame each player received, in order. */
  readonly frames: Record<Pid, ServerMessage[]>;
  /** The latest view + stateVersion each player holds. */
  view(pid: Pid): { view: PlayerView; stateVersion: number };
  /** The seat a player holds (join order: p0 → seat 0 …). */
  seatOf(pid: Pid): SeatIndex;
  pidAt(seat: SeatIndex): Pid;
}

function table(def: GameDef, seed: number): Table {
  const server = new InProcessServer({ def, rng: mulberry32(seed) });
  const frames: Record<Pid, ServerMessage[]> = { p0: [], p1: [], p2: [], p3: [] };
  for (const pid of playerIds) server.connect(pid, (msg) => frames[pid].push(msg));
  for (const pid of playerIds) server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId: pid });
  const seats = new Map<Pid, SeatIndex>();
  for (const pid of playerIds) {
    const welcome = frames[pid].find((m) => m.kind === 'welcome');
    if (!welcome || welcome.kind !== 'welcome' || welcome.seat === null) throw new Error(`${pid} was not seated`);
    seats.set(pid, welcome.seat);
  }
  return {
    server,
    frames,
    view(pid) {
      for (let i = frames[pid].length - 1; i >= 0; i--) {
        const m = frames[pid][i]!;
        if ((m.kind === 'welcome' || m.kind === 'state') && m.view !== null && m.view.kind === 'seated') {
          const view: PlayerView = m.view;
          return { view, stateVersion: m.stateVersion };
        }
      }
      throw new Error(`${pid} has no seated view`);
    },
    seatOf: (pid) => seats.get(pid)!,
    pidAt: (seat) => [...seats.entries()].find(([, s]) => s === seat)![0],
  };
}

/** Send `move` as `pid` on the state it holds; return the frames each player got *after* the send. */
function send(t: Table, pid: Pid, move: Move, seq = 0): Record<Pid, ServerMessage[]> {
  const before = Object.fromEntries(playerIds.map((p) => [p, t.frames[p].length])) as Record<Pid, number>;
  t.server.handle({ kind: 'move', playerId: pid, seq, basedOnStateVersion: t.view(pid).stateVersion, move });
  return Object.fromEntries(playerIds.map((p) => [p, t.frames[p].slice(before[p])])) as Record<Pid, ServerMessage[]>;
}

const onTurn = (t: Table): { pid: Pid; seat: SeatIndex; view: PlayerView } => {
  const v0 = t.view('p0').view;
  const seat =
    v0.phase.kind === 'playing' ? v0.phase.currentPlayer : v0.phase.kind === 'bidding' ? v0.phase.bidder : null;
  if (seat === null) throw new Error(`no single seat on turn in phase ${v0.phase.kind}`);
  const pid = t.pidAt(seat);
  return { pid, seat, view: t.view(pid).view };
};

/** The error the sender got, and the proof that it was the only frame anyone got. */
function expectRejected(after: Record<Pid, ServerMessage[]>, sender: Pid, code: string, seq = 0): void {
  expect(after[sender]).toHaveLength(1);
  const err = after[sender][0]!;
  expect(err.kind).toBe('error');
  if (err.kind !== 'error') return;
  expect(err.code).toBe(code);
  expect(err.seq).toBe(seq);
  for (const pid of playerIds) {
    if (pid !== sender) expect(after[pid], `${pid} must see nothing for a rejected move`).toEqual([]);
  }
}

describe('hostile-but-valid moves through InProcessServer (§5.3)', () => {
  it('a forged suit/rank on a real card id is played as the real card, and every seat sees the real card', () => {
    const t = table(whist, 7);
    const { pid, seat, view } = onTurn(t);
    const real = view.hand[0]!;
    const forged: Card = { suit: otherSuit(real.suit), rank: 99, id: real.id };
    const after = send(t, pid, { kind: 'play', seat, card: forged });
    for (const p of playerIds) {
      expect(after[p].map((m) => m.kind)).toEqual(['state']);
      const state = after[p][0]!;
      if (state.kind !== 'state' || state.view === null || state.view.phase.kind !== 'playing') {
        throw new Error('expected a playing state push');
      }
      const played = state.view.phase.trick.plays[0]!.card;
      expect(played).toEqual(real);
      expect(state.view.phase.trick.leadSuit).toBe(real.suit);
    }
  });

  it('an unknown card id is illegal-move to the sender only', () => {
    const t = table(whist, 7);
    const { pid, seat } = onTurn(t);
    const ghost: Card = { suit: 'clubs', rank: 2, id: '__not-a-real-card' };
    expectRejected(send(t, pid, { kind: 'play', seat, card: ghost }), pid, 'illegal-move');
  });

  it("a card another seat holds is illegal-move — the sender's own hand is the only source of ids", () => {
    const t = table(whist, 7);
    const { pid, seat } = onTurn(t);
    const victim = playerIds.find((p) => p !== pid)!;
    const theirs = t.view(victim).view.hand[0]!;
    expectRejected(send(t, pid, { kind: 'play', seat, card: theirs }), pid, 'illegal-move');
  });

  it('a play that names another seat is not-your-turn, whichever card it carries', () => {
    const t = table(whist, 7);
    const { pid, seat, view } = onTurn(t);
    const other = ((seat + 1) % 4) as SeatIndex;
    expectRejected(send(t, pid, { kind: 'play', seat: other, card: view.hand[0]! }), pid, 'not-your-turn');
  });

  it('a play out of turn from a seat that is not on turn is not-your-turn, and the table stays put', () => {
    const t = table(whist, 7);
    const { pid } = onTurn(t);
    const eager = playerIds.find((p) => p !== pid)!;
    const seat = t.seatOf(eager);
    const card = t.view(eager).view.hand[0]!;
    expectRejected(send(t, eager, { kind: 'play', seat, card }), eager, 'not-your-turn');
    expect(t.view('p0').stateVersion).toBe(t.view(pid).stateVersion);
  });

  it('a play during the passing phase is not-your-turn (wrong phase), not a crash', () => {
    const t = table(hearts, 3);
    const view = t.view('p0').view;
    expect(view.phase.kind).toBe('passing');
    expectRejected(send(t, 'p0', { kind: 'play', seat: t.seatOf('p0'), card: view.hand[0]! }), 'p0', 'not-your-turn');
  });

  it('passing the same card id three times is illegal-move; no seat sees a selection', () => {
    const t = table(hearts, 3);
    const seat = t.seatOf('p0');
    const one = t.view('p0').view.hand[0]!;
    expectRejected(send(t, 'p0', { kind: 'passSelect', seat, cards: [one, one, one] }), 'p0', 'illegal-move');
  });

  it('a forged suit on passed card ids is canonicalized; the sender sees their real cards, nobody else sees any', () => {
    const t = table(hearts, 3);
    const seat = t.seatOf('p0');
    const picks = t.view('p0').view.hand.slice(0, 3);
    const forged = picks.map((c) => ({ suit: otherSuit(c.suit), rank: 99, id: c.id }));
    const after = send(t, 'p0', { kind: 'passSelect', seat, cards: forged });
    const own = after.p0.find((m) => m.kind === 'state');
    if (!own || own.kind !== 'state' || own.view === null || own.view.kind !== 'seated' || own.view.phase.kind !== 'passing') {
      throw new Error('expected a passing-phase state push');
    }
    // The sender's own selection is visible to them, as the real cards.
    expect(own.view.phase.selections[seat]).toEqual({ state: 'visible', cards: picks });
    let seen = 0;
    for (const p of ['p1', 'p2', 'p3'] as const) {
      for (const m of after[p]) {
        if (m.kind !== 'state' || m.view === null || m.view.phase.kind !== 'passing') continue;
        // Committed, never the cards.
        expect(m.view.phase.selections[seat]).toEqual({ state: 'committed' });
        seen++;
      }
    }
    expect(seen).toBe(3);
  });

  it('a fractional bid and a NaN bid are illegal-move at the reducer, not only at the schema', () => {
    for (const bid of [1.5, Number.NaN]) {
      const t = table(ohHell, 3);
      const { pid, seat, view } = onTurn(t);
      expect(view.phase.kind).toBe('bidding');
      expectRejected(send(t, pid, { kind: 'bid', seat, bid }), pid, 'illegal-move');
    }
  });

  it('after a rejection the same seat plays a legal card with the next seq, and the table moves on', () => {
    const t = table(whist, 7);
    const { pid, seat, view } = onTurn(t);
    const ghost: Card = { suit: 'clubs', rank: 2, id: '__ghost' };
    expectRejected(send(t, pid, { kind: 'play', seat, card: ghost }), pid, 'illegal-move');
    const after = send(t, pid, { kind: 'play', seat, card: view.hand[0]! }, 1);
    for (const p of playerIds) expect(after[p].map((m) => m.kind)).toEqual(['state']);
  });
});
