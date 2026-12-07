// useRemoteMatch: the client-side trick-hold beat.
//
// A push that raises the completed-trick count is rendered and then held for
// `trickHoldMs`; pushes that land during the hold are buffered (newest wins)
// and applied when it ends — which may itself start the next hold. Own moves
// are refused during the hold (the widgets are disabled too). A handshake
// (`welcome`) clears any hold, and `trickHoldMs: 0` disables the beat.
//
// The pushes are REAL server output: a full Whist hand is recorded from an
// InProcessServer against four bots, then replayed into the hook through a
// scripted transport so each step is deterministic.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { cutthroatWhist } from '../../src/games/index.js';
import { InProcessServer, LocalClient } from '../../src/server/index.js';
import { tacticianBot } from '../../src/bots/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { useRemoteMatch } from '../../src/ui/hooks/useRemoteMatch.js';
import type { RemoteTransport, TransportStatus } from '../../src/ui/data/remoteTransport.js';
import type { ClientMessage, ServerMessage } from '../../src/wire/types.js';

type StateMsg = Extract<ServerMessage, { kind: 'state' }>;
type WelcomeMsg = Extract<ServerMessage, { kind: 'welcome' }>;

/** Record every push to seat 0 across one full Whist hand. */
function recordHand(): { welcome: WelcomeMsg; states: StateMsg[] } {
  const server = new InProcessServer({ def: cutthroatWhist, rng: mulberry32(3), targetScore: 100 });
  const ids = ['p0', 'p1', 'p2', 'p3'] as const;
  const inbox: ServerMessage[] = [];
  const clients = ids.map((playerId, i) =>
    new LocalClient({
      playerId,
      bot: tacticianBot,
      send: (msg: ClientMessage) => server.handle(msg),
      rng: mulberry32(7 + i),
      def: cutthroatWhist,
    }),
  );
  ids.forEach((playerId, i) => {
    server.connect(playerId, (msg) => {
      if (i === 0) inbox.push(msg);
      clients[i]!.receive(msg);
    });
  });
  // Seat 0 first so its welcome carries no view yet; the table-full join deals.
  for (const c of clients) c.join();
  const welcome = inbox.find((m): m is WelcomeMsg => m.kind === 'welcome')!;
  // Dealt pushes only: the other seats' joins push presence-only states (no
  // view) that have no trick to hold.
  const states = inbox.filter((m): m is StateMsg => m.kind === 'state' && m.view !== null);
  return { welcome, states };
}

/** A transport the test drives by hand: `push` delivers a server message. */
function scripted(welcome: WelcomeMsg): RemoteTransport & { push: (m: ServerMessage) => void; sent: ClientMessage[] } {
  let status: TransportStatus = 'idle';
  const msgH = new Set<(m: ServerMessage) => void>();
  const stH = new Set<(s: TransportStatus) => void>();
  const sent: ClientMessage[] = [];
  const set = (s: TransportStatus): void => {
    status = s;
    for (const h of stH) h(s);
  };
  const push = (m: ServerMessage): void => {
    for (const h of msgH) h(m);
  };
  return {
    get status() {
      return status;
    },
    open: async () => {
      set('connecting');
      set('open');
    },
    send: (m: ClientMessage) => {
      if (status !== 'open') throw new Error(`not open (${status})`);
      sent.push(m);
      if (m.kind === 'join' || m.kind === 'rejoin') push(welcome);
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
    push,
    sent,
  };
}

const tricks = (s: StateMsg): number => s.view?.completedTricks.length ?? 0;

describe('useRemoteMatch: trick hold', () => {
  const { welcome, states } = recordHand();
  // Pushes of interest: the first with 0 / 1 / 2 completed tricks, plus a
  // LATER push still at 1 trick (the next card led after trick 1).
  const t0 = states.find((s) => tricks(s) === 0)!;
  const t1 = states.find((s) => tricks(s) === 1)!;
  const t1b = states.find((s) => tricks(s) === 1 && s.stateVersion > t1.stateVersion)!;
  const t2 = states.find((s) => tricks(s) === 2)!;

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  async function mount(trickHoldMs?: number) {
    const transport = scripted(welcome);
    const hook = renderHook(() =>
      useRemoteMatch({
        transport,
        playerId: 'p0',
        role: 'seated',
        ...(trickHoldMs !== undefined ? { trickHoldMs } : {}),
      }),
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(hook.result.current.connected).toBe(true);
    return { transport, hook };
  }

  it('recorded fixtures cover the shapes the test needs', () => {
    expect(t0).toBeDefined();
    expect(t1).toBeDefined();
    expect(t1b).toBeDefined();
    expect(t2).toBeDefined();
    expect(t1.stateVersion).toBeLessThan(t1b.stateVersion);
    expect(t1b.stateVersion).toBeLessThan(t2.stateVersion);
  });

  it('renders a trick-completing push, then holds; later pushes wait, newest wins', async () => {
    const { transport, hook } = await mount(1400);
    act(() => transport.push(t0));
    expect(hook.result.current.trickHoldActive).toBe(false);
    expect(hook.result.current.hand?.completedTricks).toHaveLength(0);

    act(() => transport.push(t1));
    expect(hook.result.current.trickHoldActive).toBe(true);
    expect(hook.result.current.hand?.completedTricks).toHaveLength(1);
    expect(hook.result.current.stateVersion).toBe(t1.stateVersion);

    // During the hold: neither push renders; the newest is kept.
    act(() => transport.push(t1b));
    act(() => transport.push(t2));
    expect(hook.result.current.stateVersion).toBe(t1.stateVersion);
    expect(hook.result.current.hand?.completedTricks).toHaveLength(1);

    act(() => {
      vi.advanceTimersByTime(1399);
    });
    expect(hook.result.current.trickHoldActive).toBe(true);
    expect(hook.result.current.stateVersion).toBe(t1.stateVersion);

    // Hold ends: the buffered t2 (not t1b) renders — and, having completed
    // another trick, starts its own hold.
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(hook.result.current.stateVersion).toBe(t2.stateVersion);
    expect(hook.result.current.hand?.completedTricks).toHaveLength(2);
    expect(hook.result.current.trickHoldActive).toBe(true);
    act(() => {
      vi.advanceTimersByTime(1400);
    });
    expect(hook.result.current.trickHoldActive).toBe(false);
    expect(hook.result.current.stateVersion).toBe(t2.stateVersion);
  });

  it('a push at the same trick count renders immediately (no hold)', async () => {
    const { transport, hook } = await mount(1400);
    act(() => transport.push(t1));
    act(() => {
      vi.advanceTimersByTime(1400);
    });
    expect(hook.result.current.trickHoldActive).toBe(false);
    act(() => transport.push(t1b));
    expect(hook.result.current.trickHoldActive).toBe(false);
    expect(hook.result.current.stateVersion).toBe(t1b.stateVersion);
  });

  it('refuses submit() during the hold, accepts it after', async () => {
    const { transport, hook } = await mount(1400);
    act(() => transport.push(t1));
    expect(hook.result.current.trickHoldActive).toBe(true);
    const sentBefore = transport.sent.length;
    let accepted = false;
    act(() => {
      accepted = hook.result.current.submit({
        kind: 'play',
        seat: 0,
        card: { id: 'spades-14', suit: 'spades', rank: 14 },
      });
    });
    expect(accepted).toBe(false);
    expect(transport.sent.length).toBe(sentBefore);

    act(() => {
      vi.advanceTimersByTime(1400);
    });
    act(() => {
      accepted = hook.result.current.submit({
        kind: 'play',
        seat: 0,
        card: { id: 'spades-14', suit: 'spades', rank: 14 },
      });
    });
    // The hook doesn't know whose turn it is — the server does — so it sends;
    // what matters here is that the hold no longer blocks it.
    expect(accepted).toBe(true);
    const move = transport.sent.at(-1)!;
    expect(move.kind).toBe('move');
    if (move.kind === 'move') expect(move.basedOnStateVersion).toBe(t1.stateVersion);
  });

  it('a welcome (re-handshake) clears the hold and drops the buffer', async () => {
    const { transport, hook } = await mount(1400);
    act(() => transport.push(t1));
    act(() => transport.push(t2)); // buffered
    expect(hook.result.current.trickHoldActive).toBe(true);
    act(() => transport.push({ ...welcome, resumed: true, view: t1b.view, stateVersion: t1b.stateVersion }));
    expect(hook.result.current.trickHoldActive).toBe(false);
    expect(hook.result.current.stateVersion).toBe(t1b.stateVersion);
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    // The buffered t2 was discarded with the old hold.
    expect(hook.result.current.stateVersion).toBe(t1b.stateVersion);
  });

  it('trickHoldMs: 0 disables the beat entirely', async () => {
    const { transport, hook } = await mount(0);
    act(() => transport.push(t1));
    expect(hook.result.current.trickHoldActive).toBe(false);
    act(() => transport.push(t1b));
    expect(hook.result.current.stateVersion).toBe(t1b.stateVersion);
    act(() => transport.push(t2));
    expect(hook.result.current.stateVersion).toBe(t2.stateVersion);
    expect(hook.result.current.trickHoldActive).toBe(false);
  });
});
