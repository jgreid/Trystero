// useRemoteMatch: reconnect is role-aware and never strands the client (K2/K3
// in V3_HARDENING_PLAN).
//
// Regressions covered:
//   - the reconnect handshake sent `rejoin` regardless of role; a spectator's
//     subscription is dropped server-side on disconnect, so it could never
//     come back;
//   - `rejoin-failed` / `unknown-player` became a banner and a dead board;
//   - a move queued during an outage was discarded by a timer;
//   - a move sent into a socket already dead (the close not yet delivered, as
//     Safari does for seconds after a server restart) was lost for good;
//   - the handshake refs persisted across a NEW transport instance (a remoteUrl
//     change), so the new server got `rejoin` instead of `join`.
//
// The hook is driven against a REAL InProcessServer through a bridged
// transport with a controllable drop/reopen. The other three seats are
// `fillSeatsWithBots` bots: their moves are deferred to setTimeout(0), so the
// hook — seat 3, last in the seat map — never receives re-entrant pushes with
// regressing stateVersions (synchronous LocalClients would act inside
// broadcastState). Fake timers drive the bots one millisecond at a time; the
// clock never advances ≥ 45 s while connected, or the keepalive ping would show
// up in `sent`.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { whist } from '../../src/games/index.js';
import { InProcessServer, fillSeatsWithBots, type BotFillHandle } from '../../src/server/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { useRemoteMatch } from '../../src/ui/hooks/useRemoteMatch.js';
import type { RemoteRole } from '../../src/ui/data/persistence.js';
import type { RemoteTransport, TransportStatus } from '../../src/ui/data/remoteTransport.js';
import type { ClientMessage, ServerMessage } from '../../src/wire/types.js';
import { WIRE_VERSION } from '../../src/wire/types.js';
import type { HandState, Move } from '../../src/core/types.js';

type Bridge = RemoteTransport & {
  readonly sent: ClientMessage[];
  drop(): void;
  /** The socket is dead but has not said so: sends vanish until `drop`. */
  goDeaf(): void;
  reopen(next?: InProcessServer): void;
  push(m: ServerMessage): void;
  readonly reconnectNowCalls: number;
  setAttempt(n: number): void;
};

/**
 * A transport that bridges send → InProcessServer.handle and pushes server
 * messages back synchronously. `drop` severs the sink (a transport drop, seat
 * kept); `reopen` re-attaches it — to another server when given one, as a
 * transport that reconnects to a room whose Durable Object has been swapped.
 */
function bridged(playerId: string, initial: InProcessServer): Bridge {
  let server = initial;
  let status: TransportStatus = 'idle';
  let attempt = 0;
  let reconnectNowCalls = 0;
  let deaf = false;
  const sent: ClientMessage[] = [];
  const msgH = new Set<(m: ServerMessage) => void>();
  const stH = new Set<(s: TransportStatus) => void>();
  const sink = (m: ServerMessage): void => {
    for (const h of msgH) h(m);
  };
  const set = (s: TransportStatus): void => {
    status = s;
    for (const h of stH) h(s);
  };
  return {
    get status() {
      return status;
    },
    get attempt() {
      return attempt;
    },
    get reconnectNowCalls() {
      return reconnectNowCalls;
    },
    open: async () => {
      set('connecting');
      server.connect(playerId, sink);
      set('open');
    },
    send: (m) => {
      if (status !== 'open') throw new Error(`not open (${status})`);
      if (deaf) return;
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
    close: () => {
      set('closed');
      server.disconnect(playerId);
    },
    reconnectNow: () => {
      reconnectNowCalls += 1;
    },
    goDeaf: () => {
      deaf = true;
    },
    drop: () => {
      deaf = false;
      server.disconnect(playerId);
      attempt = 1;
      set('reconnecting');
    },
    reopen: (next) => {
      if (next) server = next;
      server.connect(playerId, sink);
      attempt = 0;
      set('open');
    },
    push: sink,
    sent,
    setAttempt: (n) => {
      attempt = n;
      set('reconnecting');
    },
  };
}

const botHandles: BotFillHandle[] = [];

/** A Whist server with three bots seated (0–2); the fourth join deals. */
function seatedTable(seed: number): InProcessServer {
  const server = new InProcessServer({ def: whist, rng: mulberry32(seed) });
  botHandles.push(fillSeatsWithBots(server, { def: whist, count: 3, seed: seed + 100 }));
  return server;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  for (const b of botHandles) b.stop();
  botHandles.length = 0;
  vi.useRealTimers();
});

function mountHook(transport: Bridge, playerId: string, role: RemoteRole) {
  const messages: ServerMessage[] = [];
  const rendered = renderHook(() =>
    useRemoteMatch({
      transport,
      playerId,
      role,
      trickHoldMs: 0,
      onMessage: (m) => messages.push(m),
    }),
  );
  return { ...rendered, messages };
}

/** The bridge emits 'open' synchronously in the effect; flush the resulting state. */
const settle = () =>
  act(async () => {
    await Promise.resolve();
  });

/** One bot tick: the deferred bot moves fire. */
const tick = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(1);
  });

const isOurTurn = (hand: HandState | null): boolean =>
  hand !== null && hand.phase.kind === 'playing' && hand.phase.currentPlayer === 3;

async function untilOurTurn(current: () => { hand: HandState | null }): Promise<HandState> {
  for (let i = 0; i < 12 && !isOurTurn(current().hand); i++) await tick();
  const hand = current().hand;
  expect(isOurTurn(hand)).toBe(true);
  return hand!;
}

const legalMove = (hand: HandState): Move => ({
  kind: 'play',
  seat: 3,
  card: whist.legalMoves(hand, 3)[0]!,
});

const kinds = (ms: readonly { kind: string }[]): string[] => ms.map((m) => m.kind);

describe('useRemoteMatch: seated reconnect', () => {
  it('drop → reopen sends rejoin → welcome{resumed:true} → a subsequent move is accepted', async () => {
    const t = bridged('me', seatedTable(1));
    const { result, messages } = mountHook(t, 'me', 'seated');
    await settle();
    expect(result.current.seat).toBe(3);
    expect(result.current.connected).toBe(true);
    const hand = await untilOurTurn(() => result.current);
    const v0 = result.current.stateVersion;

    act(() => t.drop());
    expect(result.current.connected).toBe(false);
    expect(result.current.status).toBe('reconnecting');
    expect(result.current.reconnectAttempt).toBe(1);

    messages.length = 0;
    act(() => t.reopen());
    expect(t.sent.at(-1)).toMatchObject({ kind: 'rejoin', lastStateVersion: v0 });
    expect(messages.some((m) => m.kind === 'welcome' && m.resumed && m.seat === 3)).toBe(true);
    expect(result.current.connected).toBe(true);
    expect(result.current.reconnectAttempt).toBe(0);

    let ok = false;
    act(() => {
      ok = result.current.submit(legalMove(hand));
    });
    expect(ok).toBe(true);
    expect(result.current.stateVersion).toBeGreaterThan(v0);
    expect(messages.some((m) => m.kind === 'error')).toBe(false);
  });
});

describe('useRemoteMatch: spectator reconnect', () => {
  it('drop → reopen sends spectate (never rejoin) → welcome with seat null and a view', async () => {
    // Three bots + a passive fourth seat so the table deals and stalls at the
    // anchor's turn at the latest — the clock never advances here.
    const server = seatedTable(3);
    server.connect('anchor', () => {});
    server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId: 'anchor' });

    const t = bridged('watcher', server);
    const { result, messages } = mountHook(t, 'watcher', 'spectator');
    await settle();
    expect(result.current.seat).toBeNull();
    expect(result.current.hand).not.toBeNull();
    expect(result.current.connected).toBe(true);
    expect(server.spectatorCount()).toBe(1);

    // The server reclaims a spectator's subscription on disconnect.
    act(() => t.drop());
    expect(server.spectatorCount()).toBe(0);

    messages.length = 0;
    act(() => t.reopen());
    expect(t.sent.at(-1)!.kind).toBe('spectate');
    expect(t.sent.some((m) => m.kind === 'rejoin')).toBe(false);
    const welcome = messages.filter((m) => m.kind === 'welcome').at(-1);
    expect(welcome).toBeDefined();
    expect(welcome!.kind === 'welcome' && welcome!.seat).toBeNull();
    expect(welcome!.kind === 'welcome' && welcome!.view).not.toBeNull();
    expect(result.current.connected).toBe(true);
    expect(server.spectatorCount()).toBe(1);
    expect(messages.some((m) => m.kind === 'error' && m.code === 'rejoin-failed')).toBe(false);
  });
});

describe('useRemoteMatch: handshake fallback', () => {
  it('rejoin-failed: reopen against a fresh server → join → welcome → seated; a move queued during the outage is discarded', async () => {
    const t = bridged('me', seatedTable(1));
    const { result, messages } = mountHook(t, 'me', 'seated');
    await settle();
    const handA = await untilOurTurn(() => result.current);

    act(() => t.drop());
    let ok = false;
    act(() => {
      ok = result.current.submit(legalMove(handA));
    });
    expect(ok).toBe(true);
    expect(t.sent.some((m) => m.kind === 'move')).toBe(false);

    // Server B has no binding for 'me' (three bots, one free seat).
    const serverB = seatedTable(2);
    messages.length = 0;
    act(() => t.reopen(serverB));

    expect(kinds(t.sent.slice(-2))).toEqual(['rejoin', 'join']);
    const errorAt = messages.findIndex((m) => m.kind === 'error' && m.code === 'rejoin-failed');
    const welcomeAt = messages.findIndex((m) => m.kind === 'welcome');
    expect(errorAt).toBeGreaterThanOrEqual(0);
    expect(welcomeAt).toBeGreaterThan(errorAt);
    expect(messages[welcomeAt]).toMatchObject({ kind: 'welcome', resumed: false, seat: 3 });
    expect(result.current.seat).toBe(3);
    expect(result.current.connected).toBe(true);
    // The move built on A's stateVersion must never reach B.
    expect(t.sent.some((m) => m.kind === 'move')).toBe(false);

    const handB = await untilOurTurn(() => result.current);
    const vB = result.current.stateVersion;
    act(() => {
      ok = result.current.submit(legalMove(handB));
    });
    expect(ok).toBe(true);
    expect(result.current.stateVersion).toBeGreaterThan(vB);
    // Refs were reset: the first move on B restarts the seq counter.
    const move = t.sent.filter((m) => m.kind === 'move').at(-1);
    expect(move).toMatchObject({ kind: 'move', seq: 0 });
  });

  it('rejoin-failed clears the board with the refs: nothing can be submitted against the forgotten server before the fallback welcome', async () => {
    const t = bridged('me', seatedTable(1));
    const { result, messages } = mountHook(t, 'me', 'seated');
    await settle();
    const handA = await untilOurTurn(() => result.current);

    // The reply lands while the socket is down again (a real socket's
    // round-trip is the window a synchronous bridge cannot open): the refs
    // reset, no handshake can go out yet, and the OLD board must not stay
    // rendered and actionable meanwhile.
    act(() => t.drop());
    act(() => t.push({ kind: 'error', code: 'rejoin-failed', message: 'x' }));
    expect(result.current.hand).toBeNull();
    expect(result.current.seat).toBeNull();
    expect(result.current.match).toBeNull();
    expect(result.current.stateVersion).toBe(0);
    expect(result.current.connected).toBe(false);
    let ok = true;
    act(() => {
      ok = result.current.submit(legalMove(handA));
    });
    expect(ok).toBe(false);

    // The reopen sends the initial handshake; the still-bound server routes
    // join → rejoin. No move built on the forgotten version ever goes out.
    messages.length = 0;
    act(() => t.reopen());
    expect(t.sent.at(-1)!.kind).toBe('join');
    expect(messages.some((m) => m.kind === 'welcome' && m.resumed)).toBe(true);
    expect(t.sent.some((m) => m.kind === 'move')).toBe(false);
    expect(result.current.connected).toBe(true);
    expect(result.current.seat).toBe(3);
  });

  it('table-full on the fallback join: the board is cleared, not left dead; the error surfaces', async () => {
    const t = bridged('me', seatedTable(1));
    const errors: string[] = [];
    const rendered = renderHook(() =>
      useRemoteMatch({
        transport: t,
        playerId: 'me',
        role: 'seated',
        trickHoldMs: 0,
        onError: (m) => errors.push(m.code),
      }),
    );
    const { result } = rendered;
    await settle();
    await untilOurTurn(() => result.current);

    // Server B: three bots plus a stranger who took the last seat while we
    // were away — no binding for 'me' and no free seat.
    const serverB = seatedTable(2);
    serverB.connect('stranger', () => {});
    serverB.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId: 'stranger' });

    act(() => t.drop());
    act(() => t.reopen(serverB));
    expect(kinds(t.sent.slice(-2))).toEqual(['rejoin', 'join']);
    expect(errors).toEqual(['rejoin-failed', 'table-full']);
    // Status is open but there is no session: the WaitingPanel state, with
    // no stale board from server A behind it.
    expect(result.current.status).toBe('open');
    expect(result.current.connected).toBe(false);
    expect(result.current.hand).toBeNull();
    expect(result.current.seat).toBeNull();
    expect(result.current.match).toBeNull();
  });

  it('unknown-player: the hook re-sends join and the still-bound server resumes the seat', async () => {
    const t = bridged('me', seatedTable(1));
    const { result, messages } = mountHook(t, 'me', 'seated');
    await settle();
    expect(result.current.seat).toBe(3);

    // InProcessServer can't emit this observably (sendTo drops without a
    // sink), so the bridge pushes the synthetic error against the real,
    // still-bound server.
    messages.length = 0;
    t.sent.length = 0;
    act(() => t.push({ kind: 'error', code: 'unknown-player', message: 'x', seq: 0 }));
    expect(kinds(t.sent)).toEqual(['join']);
    // The server still has 'me' bound and routes join → rejoin.
    expect(messages.some((m) => m.kind === 'welcome' && m.resumed)).toBe(true);
    expect(result.current.connected).toBe(true);

    const hand = await untilOurTurn(() => result.current);
    const v0 = result.current.stateVersion;
    let ok = false;
    act(() => {
      ok = result.current.submit(legalMove(hand));
    });
    expect(ok).toBe(true);
    expect(result.current.stateVersion).toBeGreaterThan(v0);
    expect(t.sent.filter((m) => m.kind === 'move').at(-1)).toMatchObject({ seq: 0 });
  });
});

describe('useRemoteMatch: fallback loop-breaker', () => {
  it('a fallback answered by a welcome re-arms: every such error on a live server is handled', async () => {
    const t = bridged('me', seatedTable(1));
    const { result } = mountHook(t, 'me', 'seated');
    await settle();
    expect(result.current.seat).toBe(3);

    t.sent.length = 0;
    act(() => t.push({ kind: 'error', code: 'unknown-player', message: 'x', seq: 0 }));
    act(() => t.push({ kind: 'error', code: 'unknown-player', message: 'x', seq: 0 }));
    act(() => t.push({ kind: 'error', code: 'rejoin-failed', message: 'x' }));
    // Each fallback `join` earned a welcome (the server still has 'me' bound
    // and routes join → rejoin), and each welcome re-armed the guard.
    expect(kinds(t.sent)).toEqual(['join', 'join', 'join']);
    expect(result.current.connected).toBe(true);
    expect(result.current.seat).toBe(3);
  });

  it('a fallback refused with the same code is not answered again until the next open', async () => {
    // A transport whose identity guard answers EVERY `join` with
    // unknown-player (the Node WsServer does this for a playerId that differs
    // from the socket's first-bound id): without the guard the hook would
    // re-send `join` synchronously, forever.
    let status: TransportStatus = 'idle';
    const sent: ClientMessage[] = [];
    const msgH = new Set<(m: ServerMessage) => void>();
    const stH = new Set<(s: TransportStatus) => void>();
    const set = (s: TransportStatus): void => {
      status = s;
      for (const h of stH) h(s);
    };
    const refuse = (): void => {
      for (const h of msgH) h({ kind: 'error', code: 'unknown-player', message: 'identity mismatch' });
    };
    const guard: RemoteTransport = {
      get status() {
        return status;
      },
      open: async () => {
        set('connecting');
        set('open');
      },
      send: (m) => {
        sent.push(m);
        if (m.kind === 'join') refuse();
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
    };
    const { result } = renderHook(() =>
      useRemoteMatch({ transport: guard, playerId: 'me', role: 'seated', trickHoldMs: 0 }),
    );
    await settle();
    // The initial join was refused; the fallback re-sent it ONCE; that
    // refusal was not answered.
    expect(kinds(sent)).toEqual(['join', 'join']);
    expect(result.current.connected).toBe(false);

    // The next 'open' re-arms the guard: one initial handshake, one fallback.
    act(() => set('reconnecting'));
    act(() => set('open'));
    expect(kinds(sent)).toEqual(['join', 'join', 'join', 'join']);
  });
});

describe('useRemoteMatch: queued move', () => {
  it('a move submitted while disconnected is queued, survives 10 s, and is flushed on reopen at the same stateVersion', async () => {
    const t = bridged('me', seatedTable(1));
    const { result } = mountHook(t, 'me', 'seated');
    await settle();
    const hand = await untilOurTurn(() => result.current);
    const v0 = result.current.stateVersion;

    act(() => t.drop());
    let ok = false;
    act(() => {
      ok = result.current.submit(legalMove(hand));
    });
    expect(ok).toBe(true);
    expect(t.sent.some((m) => m.kind === 'move')).toBe(false);

    // No timer ever discards the queue.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(t.sent.some((m) => m.kind === 'move')).toBe(false);

    act(() => t.reopen());
    expect(kinds(t.sent.slice(-2))).toEqual(['rejoin', 'move']);
    expect(t.sent.at(-1)).toMatchObject({ kind: 'move', basedOnStateVersion: v0 });
    expect(result.current.stateVersion).toBeGreaterThan(v0);
  });
});

describe('useRemoteMatch: a move sent into a dead socket', () => {
  it('is sent again on the reconnect when the server never saw it', async () => {
    const t = bridged('me', seatedTable(1));
    const { result } = mountHook(t, 'me', 'seated');
    await settle();
    const hand = await untilOurTurn(() => result.current);
    const v0 = result.current.stateVersion;

    act(() => t.goDeaf());
    let ok = false;
    act(() => {
      ok = result.current.submit(legalMove(hand));
    });
    expect(ok).toBe(true);
    // It looked sent, so nothing is queued and nothing reached the server.
    expect(result.current.queued).toBe(false);
    expect(t.sent.some((m) => m.kind === 'move')).toBe(false);

    act(() => t.drop());
    act(() => t.reopen());
    expect(kinds(t.sent.slice(-2))).toEqual(['rejoin', 'move']);
    expect(t.sent.at(-1)).toMatchObject({ kind: 'move', basedOnStateVersion: v0 });
    expect(result.current.stateVersion).toBeGreaterThan(v0);
  });

  it('is not sent again when the server did apply it before the drop', async () => {
    const t = bridged('me', seatedTable(1));
    const { result } = mountHook(t, 'me', 'seated');
    await settle();
    const hand = await untilOurTurn(() => result.current);

    act(() => {
      result.current.submit(legalMove(hand));
    });
    const moves = () => t.sent.filter((m) => m.kind === 'move').length;
    expect(moves()).toBe(1);
    act(() => t.drop());
    act(() => t.reopen());
    expect(moves()).toBe(1);
  });
});

describe('useRemoteMatch: reconnect surface', () => {
  it('exposes reconnectAttempt (updated on repeated notifications) and forwards reconnectNow', async () => {
    const t = bridged('me', seatedTable(1));
    const { result } = mountHook(t, 'me', 'seated');
    await settle();

    act(() => t.setAttempt(1));
    act(() => t.setAttempt(2));
    expect(result.current.reconnectAttempt).toBe(2);

    act(() => result.current.reconnectNow());
    expect(t.reconnectNowCalls).toBe(1);

    act(() => t.reopen());
    expect(result.current.reconnectAttempt).toBe(0);
  });
});

describe('useRemoteMatch: presence', () => {
  it('is null before the welcome, then follows every push — including presence-only pushes during a hold', async () => {
    // Three bots, a human anchor at seat 3, and the hook as a spectator: the
    // anchor's socket dropping and returning is what the spectator sees.
    const server = seatedTable(5);
    server.connect('anchor', () => {});
    server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId: 'anchor' });
    const t = bridged('watcher', server);
    const messages: ServerMessage[] = [];
    const { result } = renderHook(() =>
      // A long hold so the presence-only push must bypass it; opened by hand
      // below so the pre-welcome value can be seen.
      useRemoteMatch({
        transport: t,
        playerId: 'watcher',
        role: 'spectator',
        trickHoldMs: 60_000,
        autoConnect: false,
        onMessage: (m) => messages.push(m),
      }),
    );
    expect(result.current.presence).toBeNull();
    await act(async () => {
      await t.open();
    });
    expect(result.current.presence).toEqual(['bot', 'bot', 'bot', 'connected']);

    act(() => server.disconnect('anchor'));
    expect(result.current.presence).toEqual(['bot', 'bot', 'bot', 'away']);
    act(() => server.connect('anchor', () => {}));
    expect(result.current.presence).toEqual(['bot', 'bot', 'bot', 'connected']);

    // Enter a real hold: a push whose view completed a trick (built from the
    // welcome's view so nothing else changes). No timer runs, so the hold
    // stays up for the rest of the test.
    const welcome = messages.find((m) => m.kind === 'welcome');
    if (welcome?.kind !== 'welcome' || welcome.view === null || welcome.view.kind !== 'spectator') {
      throw new Error('expected a spectator welcome with a view');
    }
    const spectatorView = welcome.view;
    const resolved = { plays: [], leadSuit: null, trumpSuit: null, winner: 0 as const };
    act(() =>
      t.push({
        kind: 'state',
        stateVersion: welcome.stateVersion,
        match: welcome.match,
        view: { ...spectatorView, completedTricks: [resolved] },
        presence: ['bot', 'bot', 'bot', 'connected'],
      }),
    );
    expect(result.current.trickHoldActive).toBe(true);
    expect(result.current.hand?.completedTricks).toHaveLength(1);

    // Presence-only pushes during the hold: presence updates at once, the
    // rendered view does not (the push is buffered behind the hold).
    act(() => server.markBot('anchor'));
    expect(result.current.trickHoldActive).toBe(true);
    expect(result.current.presence![3]).toBe('bot');
    expect(result.current.hand?.completedTricks).toHaveLength(1);
    act(() => server.detachBot('anchor'));
    expect(result.current.presence![3]).toBe('away');
    expect(result.current.hand?.completedTricks).toHaveLength(1);
  });
});

describe('useRemoteMatch: transport swap re-handshakes with join', () => {
  it('joins the new server (not rejoin) when the transport instance changes', async () => {
    const serverA = new InProcessServer({ def: whist, rng: mulberry32(1) });
    const serverB = new InProcessServer({ def: whist, rng: mulberry32(2) });
    const tA = bridged('p1', serverA);
    const tB = bridged('p1', serverB);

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
    await settle();
    expect(result.current.seat).not.toBeNull(); // welcomed + seated by server A

    // Only look at what the NEW transport delivers.
    messages.length = 0;

    // Swap to a brand-new transport bound to a DIFFERENT server (as RemoteApp
    // does when settings.remoteUrl changes). Server B has no binding for 'p1'.
    rerender({ transport: tB });
    await settle();

    // The hook must send a fresh `join` to B → B replies `welcome`. With
    // welcomedRef still true from A it would send `rejoin` and B (no binding
    // for p1) would reply `error: rejoin-failed` — asserting on `seat` alone is
    // vacuous because it retains A's stale value, so assert on B's messages.
    expect(kinds(tB.sent)).toEqual(['join']);
    expect(kinds(messages)).toContain('welcome');
    expect(messages.some((m) => m.kind === 'error' && m.code === 'rejoin-failed')).toBe(false);
  });
});
