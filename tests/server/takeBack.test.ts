// Take-backs with consent (wire v8, the 3.1 redesign): a seated player asks to
// take back their own last move this hand; every other connected human must
// accept within TAKE_BACK_ANSWER_MS (bots and away seats accept); one refusal,
// the timeout or any move closes the request. Granted, the hand rewinds to
// before that move (every move since goes too) at a NEW stateVersion, and the
// ask counts against the player's TAKE_BACKS_PER_HAND. Never across a hand;
// the ring and counts survive a snapshot, a pending request does not.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { whist } from '../../src/games/index.js';
import { InProcessServer } from '../../src/server/InProcessServer.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { fallbackMove } from '../../src/core/botMove.js';
import { TAKE_BACKS_PER_HAND, TAKE_BACK_ANSWER_MS, WIRE_VERSION } from '../../src/wire/types.js';
import type { ServerMessage, ServerState } from '../../src/wire/types.js';
import type { HandState, SeatIndex } from '../../src/core/types.js';

type Inbox = ServerMessage[];
const IDS = ['p0', 'p1', 'p2', 'p3'] as const;

function table() {
  const server = new InProcessServer({ def: whist, rng: mulberry32(7) });
  const inboxes = new Map<string, Inbox>();
  const seqs = new Map<string, number>();
  for (const id of IDS) {
    const inbox: Inbox = [];
    inboxes.set(id, inbox);
    seqs.set(id, 0);
    server.connect(id, (m) => inbox.push(m));
    server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId: id });
  }
  const hand = (): HandState => server.snapshot().hand!;
  const version = (): number => server.snapshot().stateVersion;
  /** The seat on turn plays a legal card. */
  const play = (): void => {
    const h = hand();
    if (h.phase.kind !== 'playing') throw new Error('not playing');
    const seat = h.phase.currentPlayer;
    const move = fallbackMove(whist, h, seat)!;
    const id = IDS[seat]!;
    const seq = seqs.get(id)! + 1;
    seqs.set(id, seq);
    server.handle({ kind: 'move', playerId: id, seq, basedOnStateVersion: version(), move });
  };
  const lastState = (id: string): ServerState => inboxes.get(id)!.filter((m): m is ServerState => m.kind === 'state').at(-1)!;
  const toPlay = (): SeatIndex => {
    const h = hand();
    if (h.phase.kind !== 'playing') throw new Error('not playing');
    return h.phase.currentPlayer;
  };
  return { server, inboxes, hand, version, play, lastState, toPlay };
}

afterEach(() => vi.useRealTimers());

describe('take-backs with consent', () => {
  it('asks every other human; all accept and the hand rewinds to before the move, at a new version', () => {
    const t = table();
    const mover = t.toPlay();
    const before = t.hand();
    t.play();
    const vAfter = t.version();
    expect(t.lastState('p0').takeBack?.canRequest[mover]).toBe(true);
    t.server.handle({ kind: 'takeBackRequest', playerId: IDS[mover]! });
    const pending = t.lastState('p0').takeBack?.pending;
    expect(pending?.from).toBe(mover);
    expect(pending?.awaiting).toEqual([0, 1, 2, 3].filter((s) => s !== mover));
    expect(pending!.timeoutMs).toBeGreaterThan(0);
    // Nothing changes until the last answer.
    for (const s of pending!.awaiting.slice(0, -1)) t.server.handle({ kind: 'takeBackAnswer', playerId: IDS[s]!, accept: true });
    expect(t.version()).toBe(vAfter);
    t.server.handle({ kind: 'takeBackAnswer', playerId: IDS[pending!.awaiting.at(-1)!]!, accept: true });
    expect(t.hand()).toEqual(before);
    expect(t.version()).toBe(vAfter + 1);
    const status = t.lastState('p2').takeBack!;
    expect(status.pending).toBeNull();
    expect(status.left[mover]).toBe(TAKE_BACKS_PER_HAND - 1);
    expect(status.canRequest[mover]).toBe(false);
  });

  it('rewinds past the moves made since, back to the asker’s own last move', () => {
    const t = table();
    const mover = t.toPlay();
    const before = t.hand();
    t.play();
    t.play();
    t.play();
    t.server.handle({ kind: 'takeBackRequest', playerId: IDS[mover]! });
    for (const s of t.lastState('p0').takeBack!.pending!.awaiting) {
      t.server.handle({ kind: 'takeBackAnswer', playerId: IDS[s]!, accept: true });
    }
    expect(t.hand()).toEqual(before);
  });

  it('one refusal closes it and nothing changes', () => {
    const t = table();
    const mover = t.toPlay();
    t.play();
    const after = t.hand();
    t.server.handle({ kind: 'takeBackRequest', playerId: IDS[mover]! });
    const other = t.lastState('p0').takeBack!.pending!.awaiting[0]!;
    t.server.handle({ kind: 'takeBackAnswer', playerId: IDS[other]!, accept: false });
    expect(t.hand()).toEqual(after);
    expect(t.lastState('p0').takeBack!.pending).toBeNull();
    // The ask was not granted, so it is not counted.
    expect(t.lastState('p0').takeBack!.left[mover]).toBe(TAKE_BACKS_PER_HAND);
  });

  it('times out after TAKE_BACK_ANSWER_MS', () => {
    vi.useFakeTimers();
    const t = table();
    const mover = t.toPlay();
    t.play();
    t.server.handle({ kind: 'takeBackRequest', playerId: IDS[mover]! });
    expect(t.lastState('p0').takeBack!.pending).not.toBeNull();
    vi.advanceTimersByTime(TAKE_BACK_ANSWER_MS + 1);
    expect(t.lastState('p0').takeBack!.pending).toBeNull();
  });

  it('a move closes the request in progress', () => {
    const t = table();
    const mover = t.toPlay();
    t.play();
    t.server.handle({ kind: 'takeBackRequest', playerId: IDS[mover]! });
    t.play();
    expect(t.lastState('p0').takeBack!.pending).toBeNull();
    const answerer = [0, 1, 2, 3].find((s) => s !== mover)!;
    t.server.handle({ kind: 'takeBackAnswer', playerId: IDS[answerer]!, accept: true });
    expect(t.inboxes.get(IDS[answerer]!)!.at(-1)).toMatchObject({ kind: 'error', code: 'take-back-unavailable' });
  });

  it('with nobody else connected it applies at once', () => {
    const t = table();
    const mover = t.toPlay();
    for (const id of IDS) if (id !== IDS[mover]) t.server.disconnect(id);
    const before = t.hand();
    t.play();
    t.server.handle({ kind: 'takeBackRequest', playerId: IDS[mover]! });
    expect(t.hand()).toEqual(before);
  });

  it('refuses a player with nothing to take back, and a fifth ask in a hand', () => {
    const t = table();
    const mover = t.toPlay();
    const idle = ([0, 1, 2, 3] as const).find((s) => s !== mover)!;
    t.server.handle({ kind: 'takeBackRequest', playerId: IDS[idle]! });
    expect(t.inboxes.get(IDS[idle]!)!.at(-1)).toMatchObject({ kind: 'error', code: 'take-back-unavailable' });
    for (const id of IDS) if (id !== IDS[mover]) t.server.disconnect(id);
    for (let i = 0; i < TAKE_BACKS_PER_HAND; i++) {
      t.play();
      t.server.handle({ kind: 'takeBackRequest', playerId: IDS[mover]! });
    }
    const v = t.version();
    t.play();
    t.server.handle({ kind: 'takeBackRequest', playerId: IDS[mover]! });
    expect(t.version()).toBe(v + 1);
    expect(t.inboxes.get(IDS[mover]!)!.at(-1)).toMatchObject({ kind: 'error', code: 'take-back-unavailable' });
  });

  it('never reaches into an earlier hand', () => {
    const t = table();
    // Play out the whole first hand.
    let guard = 0;
    while (t.hand().handNumber === 1 && guard++ < 100) t.play();
    expect(t.hand().handNumber).toBe(2);
    for (const id of IDS) {
      t.server.handle({ kind: 'takeBackRequest', playerId: id });
      expect(t.inboxes.get(id)!.at(-1)).toMatchObject({ kind: 'error', code: 'take-back-unavailable' });
    }
  });

  it('the remembered moves survive a snapshot; a pending request does not', () => {
    const t = table();
    const mover = t.toPlay();
    const before = t.hand();
    t.play();
    t.server.handle({ kind: 'takeBackRequest', playerId: IDS[mover]! });
    const restored = InProcessServer.restore({ def: whist, rng: mulberry32(1) }, t.server.snapshot());
    const inbox: Inbox = [];
    restored.connect(IDS[mover]!, (m) => inbox.push(m));
    restored.handle({ kind: 'rejoin', wireVersion: WIRE_VERSION, playerId: IDS[mover]!, lastStateVersion: 0 });
    const welcome = inbox.find((m) => m.kind === 'welcome');
    expect(welcome?.kind === 'welcome' && welcome.takeBack?.pending).toBeNull();
    restored.handle({ kind: 'takeBackRequest', playerId: IDS[mover]! });
    expect(restored.snapshot().hand).toEqual(before);
  });
});
