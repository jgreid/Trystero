// B8: simultaneous Hearts passes never surface `stale-state` to a human.
//
// The server serialises pass commits with exact optimistic concurrency. When
// another seat's pass commits while ours is in flight, ours bounces
// `stale-state`; the hook resubmits the same cards against the new version
// (the latest push still shows our selection awaiting) and never reports it.
//
// Driven against a real InProcessServer through a bridged transport whose
// inbound side can be held, so the test can make the other seat's push and
// our pass cross on the wire exactly as they do on a real network.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import './setup.js';
import { hearts } from '../../src/games/index.js';
import { InProcessServer } from '../../src/server/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { useRemoteMatch } from '../../src/ui/hooks/useRemoteMatch.js';
import type { RemoteTransport, TransportStatus } from '../../src/ui/data/remoteTransport.js';
import type { ClientMessage, PlayerView, ServerMessage } from '../../src/wire/types.js';
import { WIRE_VERSION } from '../../src/wire/types.js';

type HeldBridge = RemoteTransport & {
  readonly sent: ClientMessage[];
  hold(): void;
  release(): void;
};

function heldBridge(playerId: string, server: InProcessServer): HeldBridge {
  let status: TransportStatus = 'idle';
  let holding = false;
  const queue: ServerMessage[] = [];
  const sent: ClientMessage[] = [];
  const msgH = new Set<(m: ServerMessage) => void>();
  const stH = new Set<(s: TransportStatus) => void>();
  const deliver = (m: ServerMessage): void => {
    for (const h of msgH) h(m);
  };
  const sink = (m: ServerMessage): void => {
    if (holding) queue.push(m);
    else deliver(m);
  };
  const set = (s: TransportStatus): void => {
    status = s;
    for (const h of stH) h(s);
  };
  return {
    get status() {
      return status;
    },
    open: async () => {
      server.connect(playerId, sink);
      set('open');
    },
    send: (m) => {
      sent.push(m);
      server.handle(m);
    },
    onMessage: (h) => {
      msgH.add(h);
      return () => msgH.delete(h);
    },
    onStatusChange: (h) => {
      stH.add(h);
      return () => stH.delete(h);
    },
    close: () => set('closed'),
    sent,
    hold: () => {
      holding = true;
    },
    release: () => {
      holding = false;
      for (const m of queue.splice(0)) deliver(m);
    },
  };
}

/** Three manual "humans" plus the hook at seat 3, Hearts hand 1 (pass left). */
function table() {
  const server = new InProcessServer({ def: hearts, rng: mulberry32(21) });
  const views = new Map<string, { view: PlayerView | null; version: number }>();
  for (const id of ['h0', 'h1', 'h2']) {
    views.set(id, { view: null, version: 0 });
    server.connect(id, (m) => {
      if ((m.kind === 'welcome' || m.kind === 'state') && m.view?.kind === 'seated') {
        views.set(id, { view: m.view, version: m.stateVersion });
      }
    });
    server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId: id });
  }
  const passFor = (id: string): ClientMessage => {
    const { view, version } = views.get(id)!;
    if (view === null) throw new Error(`${id} has no view`);
    return {
      kind: 'move',
      playerId: id,
      seq: version,
      basedOnStateVersion: version,
      move: { kind: 'passSelect', seat: view.seat, cards: view.hand.slice(0, 3) },
    };
  };
  return { server, passFor };
}

afterEach(() => vi.useRealTimers());

describe('useRemoteMatch: a pass that loses the race is resubmitted, silently', () => {
  it('resubmits against the other seat\'s commit and never reports stale-state', async () => {
    const { server, passFor } = table();
    const transport = heldBridge('me', server);
    const onError = vi.fn();
    const { result } = renderHook(() =>
      useRemoteMatch({ transport, playerId: 'me', role: 'seated', onError, trickHoldMs: 0 }),
    );
    await act(async () => {});
    expect(result.current.seat).toBe(3);
    expect(result.current.hand?.phase.kind).toBe('passing');
    const myCards = result.current.hand!.hands[3]!.slice(0, 3);

    // Seat 0's pass commits while our pass is on the wire: its push to us and
    // our pass cross.
    transport.hold();
    server.handle(passFor('h0'));
    act(() => {
      expect(result.current.submit({ kind: 'passSelect', seat: 3, cards: myCards })).toBe(true);
    });
    act(() => transport.release());

    // The retry went out on the fresh version and the server took it.
    const passes = transport.sent.filter(
      (m): m is Extract<ClientMessage, { kind: 'move' }> => m.kind === 'move',
    );
    expect(passes).toHaveLength(2);
    expect(passes[1]!.basedOnStateVersion).toBe(passes[0]!.basedOnStateVersion + 1);
    expect(passes[1]!.move).toEqual(passes[0]!.move);
    expect(onError).not.toHaveBeenCalled();
    const snap = server.snapshot();
    const phase = snap.hand?.phase;
    expect(phase?.kind === 'passing' && phase.pass.selections[3]).toEqual(myCards);
  });

  it('a stale-state with no newer version to build on is still reported', async () => {
    const { server } = table();
    const transport = heldBridge('me', server);
    const onError = vi.fn();
    const { result } = renderHook(() =>
      useRemoteMatch({ transport, playerId: 'me', role: 'seated', onError, trickHoldMs: 0 }),
    );
    await act(async () => {});
    // A hand-built move on a version the server never had: no newer push to
    // retry against, so the error is the caller's to see.
    act(() => {
      transport.send({
        kind: 'move',
        playerId: 'me',
        seq: 99,
        basedOnStateVersion: 999,
        move: { kind: 'passSelect', seat: 3, cards: result.current.hand!.hands[3]!.slice(0, 3) },
      });
    });
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ code: 'stale-state' }));
  });
});
