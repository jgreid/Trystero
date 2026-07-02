// useRemoteMatch: switching transport (a remoteUrl change) must re-handshake.
//
// Regression: the hook's handshake refs (welcomedRef etc.) persisted across a
// NEW transport instance. RemoteApp rebuilds the transport when settings.remoteUrl
// changes; with welcomedRef still true, the new transport's first 'open' sent
// `rejoin` to a server that never welcomed this player → `rejoin-failed`, and the
// client was stuck (no seat) until a full page reload. The [transport] effect must
// reset those refs so the new transport performs the initial `join`.

import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import './setup.js';
import { whist } from '../../src/games/index.js';
import { InProcessServer } from '../../src/server/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { useRemoteMatch } from '../../src/ui/hooks/useRemoteMatch.js';
import type { RemoteTransport, TransportStatus } from '../../src/ui/data/remoteTransport.js';
import type { ClientMessage, ServerMessage } from '../../src/wire/types.js';

// A minimal transport that bridges send → InProcessServer.handle and pushes
// server messages back synchronously (no real sockets/timers → deterministic).
function bridged(server: InProcessServer, playerId: string): RemoteTransport {
  let status: TransportStatus = 'idle';
  const msgH = new Set<(m: ServerMessage) => void>();
  const stH = new Set<(s: TransportStatus) => void>();
  const set = (s: TransportStatus): void => {
    status = s;
    for (const h of stH) h(s);
  };
  return {
    get status() {
      return status;
    },
    open: async () => {
      set('connecting');
      server.connect(playerId, (m) => {
        for (const h of msgH) h(m);
      });
      set('open');
    },
    send: (m: ClientMessage) => {
      if (status !== 'open') throw new Error(`not open (${status})`);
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
    close: () => {
      set('closed');
      server.disconnect(playerId);
    },
  };
}

describe('useRemoteMatch: transport swap re-handshakes with join', () => {
  it('joins the new server (not rejoin) when the transport instance changes', async () => {
    const serverA = new InProcessServer({ def: whist, rng: mulberry32(1) });
    const serverB = new InProcessServer({ def: whist, rng: mulberry32(2) });
    const tA = bridged(serverA, 'p1');
    const tB = bridged(serverB, 'p1');

    const messages: ServerMessage[] = [];
    const { result, rerender } = renderHook(
      ({ transport }: { transport: RemoteTransport }) =>
        useRemoteMatch({
          transport,
          playerId: 'p1',
          role: 'seated',
          onMessage: (m) => messages.push(m),
        }),
      { initialProps: { transport: tA } },
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.seat).not.toBeNull(); // welcomed + seated by server A

    // Only look at what the NEW transport delivers.
    messages.length = 0;

    // Swap to a brand-new transport bound to a DIFFERENT server (as RemoteApp
    // does when settings.remoteUrl changes). Server B has no binding for 'p1'.
    rerender({ transport: tB });
    await act(async () => {
      await Promise.resolve();
    });

    // The hook must send a fresh `join` to B → B replies `welcome`. Before the
    // fix, welcomedRef stayed true from A, so the hook sent `rejoin` and B (no
    // binding for p1) replied `error: rejoin-failed` with no welcome — asserting
    // on `seat` alone is vacuous because it retains A's stale value, so assert on
    // the actual messages B delivered.
    const kinds = messages.map((m) => m.kind);
    expect(kinds).toContain('welcome');
    expect(
      messages.some((m) => m.kind === 'error' && m.code === 'rejoin-failed'),
    ).toBe(false);
  });
});
