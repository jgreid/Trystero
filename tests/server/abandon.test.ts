// `abandon` (wire v3, V3_HARDENING_PLAN B3): any seated player ends the match
// for everyone. The server concludes it with no winners at the current
// scores, drops a hand-summary hold in progress, and broadcasts the final
// state then `matchOver { reason: 'abandoned', abandonedBy }` — replayed to
// anyone who (re)joins or spectates afterwards. A completed match says
// `reason: 'complete'`.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { finalizeHand } from '../../src/core/engine.js';
import { whist } from '../../src/games/index.js';
import { InProcessServer } from '../../src/server/InProcessServer.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { WIRE_VERSION } from '../../src/wire/types.js';
import type { ServerMessage } from '../../src/wire/types.js';
import { tacticianBot } from '../../src/bots/index.js';
import { LocalClient } from '../../src/server/LocalClient.js';

type Inbox = ServerMessage[];

function table(opts: { handSummaryMs?: number; onCommit?: () => void } = {}) {
  const server = new InProcessServer({ def: whist, rng: mulberry32(7), ...opts });
  const inboxes = new Map<string, Inbox>();
  for (const id of ['p0', 'p1', 'p2', 'p3']) {
    const inbox: Inbox = [];
    inboxes.set(id, inbox);
    server.connect(id, (m) => inbox.push(m));
    server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId: id });
  }
  return { server, inboxes };
}

const matchOvers = (inbox: Inbox) => inbox.filter((m) => m.kind === 'matchOver');

afterEach(() => vi.useRealTimers());

describe('abandon', () => {
  it('ends the match for everyone: final state, then matchOver abandoned by the seat', () => {
    let commits = 0;
    const { server, inboxes } = table({ onCommit: () => commits++ });
    const v0 = server.snapshot().stateVersion;
    const c0 = commits;
    server.handle({ kind: 'abandon', playerId: 'p2' });
    expect(server.isOver()).toBe(true);
    expect(server.isAbandoned()).toBe(true);
    expect(commits).toBe(c0 + 1);
    for (const inbox of inboxes.values()) {
      const last = inbox.at(-1)!;
      expect(last).toEqual({
        kind: 'matchOver',
        winners: [],
        finalScores: [0, 0, 0, 0],
        reason: 'abandoned',
        abandonedBy: 2,
      });
      const state = inbox.at(-2)!;
      expect(state.kind === 'state' && state.stateVersion).toBe(v0 + 1);
      expect(state.kind === 'state' && state.match.winners).toEqual([]);
    }
    // No move is accepted afterwards.
    const p0 = inboxes.get('p0')!;
    server.handle({ kind: 'abandon', playerId: 'p1' });
    expect(inboxes.get('p1')!.at(-1)).toMatchObject({ kind: 'error', code: 'match-over' });
    expect(matchOvers(p0)).toHaveLength(1);
  });

  it('only a seated player can abandon', () => {
    const { server } = table();
    const watcher: Inbox = [];
    server.connect('watcher', (m) => watcher.push(m));
    server.handle({ kind: 'spectate', wireVersion: WIRE_VERSION, playerId: 'watcher' });
    server.handle({ kind: 'abandon', playerId: 'watcher' });
    expect(watcher.at(-1)).toMatchObject({ kind: 'error', code: 'not-your-turn' });
    expect(server.isOver()).toBe(false);
  });

  it('a waiting room can be abandoned before the deal', () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(1) });
    const inbox: Inbox = [];
    server.connect('solo', (m) => inbox.push(m));
    server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId: 'solo' });
    server.handle({ kind: 'abandon', playerId: 'solo' });
    expect(inbox.at(-1)).toMatchObject({ kind: 'matchOver', reason: 'abandoned', abandonedBy: 0 });
  });

  it('rejoin and spectate replay the abandoned matchOver; a snapshot keeps who abandoned', () => {
    const { server } = table();
    server.handle({ kind: 'abandon', playerId: 'p3' });
    server.disconnect('p1');
    const back: Inbox = [];
    server.connect('p1', (m) => back.push(m));
    server.handle({ kind: 'rejoin', wireVersion: WIRE_VERSION, playerId: 'p1', lastStateVersion: 0 });
    expect(back.at(-1)).toMatchObject({ kind: 'matchOver', reason: 'abandoned', abandonedBy: 3 });
    const watcher: Inbox = [];
    server.connect('w', (m) => watcher.push(m));
    server.handle({ kind: 'spectate', wireVersion: WIRE_VERSION, playerId: 'w' });
    expect(watcher.at(-1)).toMatchObject({ kind: 'matchOver', reason: 'abandoned' });

    const snap = JSON.parse(JSON.stringify(server.snapshot())) as ReturnType<InProcessServer['snapshot']>;
    expect(snap.abandonedBy).toBe(3);
    const restored = InProcessServer.restore({ def: whist, rng: mulberry32(1) }, snap);
    expect(restored.isAbandoned()).toBe(true);
    // A match that never was abandoned carries no field at all.
    expect('abandonedBy' in table().server.snapshot()).toBe(false);
  });

  it('during a hand-summary hold: the scored hand counts, the deferred deal never lands (R5)', async () => {
    vi.useFakeTimers();
    const server = new InProcessServer({ def: whist, rng: mulberry32(11), handSummaryMs: 1000, targetScore: 500 });
    const inboxes: Inbox[] = [];
    const clients: LocalClient[] = [];
    for (const id of ['b0', 'b1', 'b2', 'b3']) {
      const inbox: Inbox = [];
      inboxes.push(inbox);
      const client = new LocalClient({
        playerId: id,
        bot: tacticianBot,
        def: whist,
        rng: mulberry32(id.charCodeAt(1)),
        send: (msg) => server.handle(msg),
      });
      clients.push(client);
      server.connect(id, (m) => {
        inbox.push(m);
        client.receive(m);
      });
    }
    for (const c of clients) c.join();
    // The bots play the first hand out synchronously into the summary hold:
    // the felt shows the scored hand against the PRE-hand totals, and the
    // post-hand totals sit in the deferred match.
    expect(server.isHoldingHandSummary()).toBe(true);
    const held = server.snapshot();
    expect(held.hand?.phase.kind).toBe('scoring');
    const scored = finalizeHand(whist, held.hand!, held.match);
    expect(held.pendingAdvance?.match.cumulativeScores).toEqual(scored.cumulativeScores);
    expect(scored.cumulativeScores).not.toEqual(held.match.cumulativeScores);

    server.handle({ kind: 'abandon', playerId: 'b0' });
    expect(server.isHoldingHandSummary()).toBe(false);
    await vi.advanceTimersByTimeAsync(5000);
    // What the match ended on: the hand that was scored, not the one before
    // it — the same totals a match reaching its target would report — and
    // the felt still shows that scored hand (no deal landed).
    const over = inboxes[1]!.at(-1);
    expect(over).toMatchObject({ kind: 'matchOver', reason: 'abandoned', abandonedBy: 0 });
    expect(over?.kind === 'matchOver' && over.finalScores).toEqual(scored.cumulativeScores);
    expect(server.getMatch().handNumber).toBe(scored.handNumber);
    expect(server.snapshot().hand?.phase.kind).toBe('scoring');
    expect(server.snapshot().hand).toEqual(held.hand);
    const finalState = inboxes[1]!.filter((m) => m.kind === 'state').at(-1);
    expect(finalState?.kind === 'state' && finalState.match.cumulativeScores).toEqual(scored.cumulativeScores);
  });
});

describe('matchOver reason', () => {
  it('a match played to its target says reason: complete', () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(3), targetScore: 1 });
    const inbox: Inbox = [];
    for (const id of ['b0', 'b1', 'b2', 'b3']) {
      const client = new LocalClient({
        playerId: id,
        bot: tacticianBot,
        def: whist,
        rng: mulberry32(id.charCodeAt(1) + 9),
        send: (msg) => server.handle(msg),
      });
      server.connect(id, (m) => {
        if (id === 'b0') inbox.push(m);
        client.receive(m);
      });
      client.join();
    }
    expect(server.isOver()).toBe(true);
    const over = inbox.find((m) => m.kind === 'matchOver');
    expect(over).toMatchObject({ kind: 'matchOver', reason: 'complete' });
    expect(over && 'abandonedBy' in over).toBe(false);
  });
});
