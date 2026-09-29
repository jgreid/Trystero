// Reconnect-with-backoff behavior of WebSocketRemoteTransport.
//
// The transport doesn't talk to a real server in these tests — we shim
// `globalThis.WebSocket` with a controllable MockWebSocket and drive it
// through connect / drop / reconnect cycles with fake timers. The wire
// layer is bypassed (we don't send any frames); these tests pin the
// state-machine semantics.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  KEEPALIVE_TIMEOUT_MS,
  SUPERSEDED_CLOSE_CODE,
  WAKE_STALL_MS,
  DEFAULT_RECONNECT_CONFIG,
  WebSocketRemoteTransport,
  type TransportStatus,
} from '../../src/ui/data/remoteTransport.js';
import { MockWebSocket, installMockWebSocket, instances, liveInstances } from './mockWebSocket.js';
import { KEEPALIVE_REQUEST, KEEPALIVE_RESPONSE } from '../../src/wire/serialize.js';

let restore: () => void = () => {};

beforeEach(() => {
  restore = installMockWebSocket();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  restore();
});

function transportWithCapturedStatuses(url = 'ws://test/match'): {
  readonly transport: WebSocketRemoteTransport;
  readonly statuses: TransportStatus[];
} {
  const transport = new WebSocketRemoteTransport(url, {
    initialDelayMs: 100,
    maxDelayMs: 800,
    // Disable jitter so timing is deterministic; the jitter-bounds test
    // re-enables it.
    jitter: 0,
    maxAttempts: 5,
  });
  const statuses: TransportStatus[] = [];
  transport.onStatusChange((s) => statuses.push(s));
  return { transport, statuses };
}

// ─── Tests ──────────────────────────────────────────────────────────────────

describe('WebSocketRemoteTransport: initial connect', () => {
  it('resolves open() on the first WS onopen and emits connecting → open', async () => {
    const { transport, statuses } = transportWithCapturedStatuses();
    const opened = transport.open();
    expect(transport.status).toBe('connecting');

    // The constructor synchronously spawns the WS; the test harness opens it.
    expect(instances).toHaveLength(1);
    instances[0]!.simulateOpen();

    await opened;
    expect(transport.status).toBe('open');
    expect(statuses).toEqual(['connecting', 'open']);
  });
});

describe('WebSocketRemoteTransport: unexpected drop → reconnect', () => {
  it('emits reconnecting on close and re-opens on the next attempt', async () => {
    const { transport, statuses } = transportWithCapturedStatuses();
    const opened = transport.open();
    instances[0]!.simulateOpen();
    await opened;

    // Server-side drop.
    instances[0]!.simulateClose();
    expect(transport.status).toBe('reconnecting');

    // The first backoff (100ms with jitter=0) elapses → new WS instance.
    await vi.advanceTimersByTimeAsync(100);
    expect(instances).toHaveLength(2);

    instances[1]!.simulateOpen();
    expect(transport.status).toBe('open');

    // Order: connecting → open → reconnecting → open. The hook listens for
    // the second 'open' transition to issue a `rejoin`.
    expect(statuses).toEqual(['connecting', 'open', 'reconnecting', 'open']);
  });

  it('uses exponential backoff: 100, 200, 400, 800 (capped at 800)', async () => {
    const { transport } = transportWithCapturedStatuses();
    const opened = transport.open();
    instances[0]!.simulateOpen();
    await opened;

    // Drop and let every reconnect attempt also drop. Verify the timer
    // advances by 100, 200, 400, 800 between attempts.
    const expectedDelays = [100, 200, 400, 800];
    for (let i = 0; i < expectedDelays.length; i++) {
      const before = instances.length;
      instances[instances.length - 1]!.simulateClose();
      // One tick less than the expected delay → no new instance yet.
      await vi.advanceTimersByTimeAsync(expectedDelays[i]! - 1);
      expect(instances.length).toBe(before);
      // One more ms → instance spawns.
      await vi.advanceTimersByTimeAsync(1);
      expect(instances.length).toBe(before + 1);
    }
  });

  it('gives up after maxAttempts and transitions to error', async () => {
    const { transport, statuses } = transportWithCapturedStatuses();
    const opened = transport.open();
    instances[0]!.simulateOpen();
    await opened;

    // Drop, then let every retry also drop.
    instances[0]!.simulateClose();
    // 5 attempts; each spawns a new WS that we immediately fail.
    for (let i = 0; i < 5; i++) {
      await vi.advanceTimersByTimeAsync(10_000);
      // The new WS for this attempt is the latest instance.
      const ws = instances[instances.length - 1]!;
      ws.simulateClose();
    }
    // After exhausting retries, status becomes 'error'.
    expect(transport.status).toBe('error');
    expect(statuses.at(-1)).toBe('error');
  });
});

describe('WebSocketRemoteTransport: close() is terminal', () => {
  it('close() stops a pending reconnect and the status is closed', async () => {
    const { transport, statuses } = transportWithCapturedStatuses();
    const opened = transport.open();
    instances[0]!.simulateOpen();
    await opened;

    instances[0]!.simulateClose();
    expect(transport.status).toBe('reconnecting');

    transport.close();
    expect(transport.status).toBe('closed');
    const countAtClose = instances.length;

    // Advance well past the backoff window — no new WS should spawn.
    await vi.advanceTimersByTimeAsync(60_000);
    expect(instances).toHaveLength(countAtClose);
    expect(statuses.at(-1)).toBe('closed');
  });

  it('send() throws after close()', async () => {
    const { transport } = transportWithCapturedStatuses();
    const opened = transport.open();
    instances[0]!.simulateOpen();
    await opened;
    transport.close();
    expect(() =>
      transport.send({ kind: 'ping', playerId: 'p', timestamp: 0 }),
    ).toThrow(/transport not open/);
  });

  it('open() after close() rejects', async () => {
    const { transport } = transportWithCapturedStatuses();
    transport.close();
    await expect(transport.open()).rejects.toThrow(/closed/);
  });
});

describe('WebSocketRemoteTransport: failed first connect', () => {
  it('retries the initial connect; pending open() resolves on eventual success', async () => {
    const { transport } = transportWithCapturedStatuses();
    const opened = transport.open();
    // First WS instance closes before ever opening (server unreachable).
    instances[0]!.simulateClose();
    // Wait through the first backoff (100ms): a second WS spawns.
    await vi.advanceTimersByTimeAsync(100);
    expect(instances).toHaveLength(2);
    instances[1]!.simulateOpen();
    await opened;
    expect(transport.status).toBe('open');
  });
});

describe('WebSocketRemoteTransport: jitter', () => {
  it('keeps each delay within the jitter band of its target', async () => {
    const transport = new WebSocketRemoteTransport('ws://test/match', {
      initialDelayMs: 1000,
      maxDelayMs: 1000,
      jitter: 0.25,
      maxAttempts: 10,
    });
    transport.open().catch(() => {});
    instances[0]!.simulateOpen();
    // Drop and measure the next attempt's spawn time vs the target.
    instances[0]!.simulateClose();
    // The next attempt should arrive between 750ms and 1250ms.
    await vi.advanceTimersByTimeAsync(749);
    const before = instances.length;
    await vi.advanceTimersByTimeAsync(501);
    expect(instances.length).toBeGreaterThan(before);
    transport.close();
  });
});

// ─── B5: reconnect that does not give up ───────────────────────────────────

/** The true defaults (250 / 15 000 / Infinity) with deterministic delays. */
function defaultTransport(url = 'ws://test/match'): WebSocketRemoteTransport {
  return new WebSocketRemoteTransport(url, { jitter: 0 });
}

/**
 * The node project has no window/document. Stub EventTargets on globalThis
 * BEFORE open() — the wake listeners install on the first open — and delete
 * them afterwards so every other case proves open() tolerates their absence.
 */
function stubBrowserGlobals() {
  const win = new EventTarget();
  const doc = Object.assign(new EventTarget(), {
    visibilityState: 'visible' as 'visible' | 'hidden',
  });
  const g = globalThis as unknown as { window?: unknown; document?: unknown };
  g.window = win;
  g.document = doc;
  return {
    win,
    doc,
    restore: () => {
      delete g.window;
      delete g.document;
    },
  };
}

describe('WebSocketRemoteTransport: default reconnect policy', () => {
  it('pins the defaults: 250 ms doubling to 15 s, 25% jitter, unlimited attempts', () => {
    expect(DEFAULT_RECONNECT_CONFIG).toEqual({
      initialDelayMs: 250,
      maxDelayMs: 15_000,
      jitter: 0.25,
      maxAttempts: Infinity,
    });
  });

  it('keeps reconnecting past 20 consecutive drops with the delay capped at maxDelayMs; attempt counts and resets', async () => {
    const transport = defaultTransport();
    const statuses: TransportStatus[] = [];
    transport.onStatusChange((s) => statuses.push(s));
    const opened = transport.open();
    instances[0]!.simulateOpen();
    await opened;
    expect(transport.attempt).toBe(0);

    for (let i = 0; i < 20; i++) {
      const before = instances.length;
      instances[instances.length - 1]!.simulateClose();
      expect(transport.attempt).toBe(i + 1);
      expect(transport.status).toBe('reconnecting');
      const expected = Math.min(15_000, 250 * 2 ** i);
      await vi.advanceTimersByTimeAsync(expected - 1);
      expect(instances.length).toBe(before);
      await vi.advanceTimersByTimeAsync(1);
      expect(instances.length).toBe(before + 1);
    }
    expect(instances).toHaveLength(21);
    // Never 'error' — and one forced notification per scheduled attempt so a
    // consumer can re-read `attempt` each time.
    expect(transport.status).toBe('reconnecting');
    expect(statuses.filter((s) => s === 'reconnecting')).toHaveLength(20);
    expect(statuses).not.toContain('error');

    instances.at(-1)!.simulateOpen();
    expect(transport.status).toBe('open');
    expect(transport.attempt).toBe(0);
  });
});

describe('WebSocketRemoteTransport: reconnectNow()', () => {
  it('during backoff spawns a socket immediately and cancels the timer', async () => {
    const transport = defaultTransport();
    const opened = transport.open();
    instances[0]!.simulateOpen();
    await opened;

    instances[0]!.simulateClose();
    expect(instances).toHaveLength(1);
    transport.reconnectNow();
    expect(instances).toHaveLength(2);
    // This IS the scheduled attempt, just early: the counter is unchanged.
    expect(transport.attempt).toBe(1);

    // The cancelled timer never fires a second socket.
    await vi.advanceTimersByTimeAsync(60_000);
    expect(instances).toHaveLength(2);

    instances[1]!.simulateOpen();
    expect(transport.status).toBe('open');
    expect(transport.attempt).toBe(0);
  });

  it('is a no-op when idle, open and closed', async () => {
    const transport = defaultTransport();
    // idle: nothing to retry before open().
    transport.reconnectNow();
    expect(instances).toHaveLength(0);

    const opened = transport.open();
    instances[0]!.simulateOpen();
    await opened;
    // open: never spawn a second socket next to a live one.
    transport.reconnectNow();
    expect(instances).toHaveLength(1);
    expect(transport.status).toBe('open');

    // closed: terminal.
    instances[0]!.simulateClose();
    transport.close();
    transport.reconnectNow();
    expect(instances).toHaveLength(1);
    expect(transport.status).toBe('closed');
  });

  it('mid-attempt aborts the CONNECTING socket at most once per attempt', async () => {
    const transport = defaultTransport();
    const opened = transport.open();
    instances[0]!.simulateOpen();
    await opened;
    instances[0]!.simulateClose();
    await vi.advanceTimersByTimeAsync(250);
    expect(instances).toHaveLength(2);

    transport.reconnectNow();
    expect(instances).toHaveLength(3);
    // A second click while the replacement is CONNECTING is a no-op: the
    // replacement gets its chance.
    transport.reconnectNow();
    transport.reconnectNow();
    expect(instances).toHaveLength(3);
    expect(liveInstances()).toEqual([instances[2]]);

    // Its failure is a new attempt (backoff), which may be aborted once again.
    instances[2]!.simulateClose();
    expect(transport.attempt).toBe(2);
    await vi.advanceTimersByTimeAsync(500);
    expect(instances).toHaveLength(4);
    transport.reconnectNow();
    expect(instances).toHaveLength(5);
    expect(liveInstances()).toEqual([instances[4]]);
  });

  it('mid-attempt aborts the CONNECTING socket and opens a fresh one, without scheduling another', async () => {
    // A network switch black-holes the in-flight socket on the dead route;
    // without this the button and the wake events were dead until the
    // browser's own connect timeout.
    const transport = defaultTransport();
    const opened = transport.open();
    instances[0]!.simulateOpen();
    await opened;

    instances[0]!.simulateClose();
    await vi.advanceTimersByTimeAsync(250);
    expect(instances).toHaveLength(2);
    const stale = instances[1]!;
    expect(stale.readyState).toBe(MockWebSocket.CONNECTING);
    expect(transport.attempt).toBe(1);

    transport.reconnectNow();
    expect(instances).toHaveLength(3);
    expect(stale.readyState).toBe(MockWebSocket.CLOSED);
    expect(liveInstances()).toEqual([instances[2]]);
    // Same attempt, retried — not a new one.
    expect(transport.attempt).toBe(1);
    expect(transport.status).toBe('reconnecting');

    // The aborted socket's close never routed through scheduleReconnect and no
    // timer is pending: nothing else spawns while #3 is CONNECTING.
    await vi.advanceTimersByTimeAsync(60_000);
    expect(instances).toHaveLength(3);

    instances[2]!.simulateOpen();
    expect(transport.status).toBe('open');
    expect(transport.attempt).toBe(0);
  });

  it('mid-attempt before the first open keeps the pending open() promise', async () => {
    const transport = defaultTransport();
    const opened = transport.open();
    expect(instances).toHaveLength(1);
    transport.reconnectNow();
    expect(instances).toHaveLength(2);
    expect(instances[0]!.readyState).toBe(MockWebSocket.CLOSED);
    expect(transport.status).toBe('connecting');
    instances[1]!.simulateOpen();
    await opened;
    expect(transport.status).toBe('open');
  });

  it("restarts from 'error' with a finite maxAttempts", async () => {
    const { transport } = transportWithCapturedStatuses();
    const opened = transport.open();
    instances[0]!.simulateOpen();
    await opened;
    instances[0]!.simulateClose();
    for (let i = 0; i < 5; i++) {
      await vi.advanceTimersByTimeAsync(10_000);
      instances[instances.length - 1]!.simulateClose();
    }
    expect(transport.status).toBe('error');
    const n = instances.length;

    transport.reconnectNow();
    expect(instances).toHaveLength(n + 1);
    expect(transport.status).toBe('reconnecting');
    // The restart is attempt #1 of the new loop (1-based while in flight —
    // the banner renders it).
    expect(transport.attempt).toBe(1);
    instances[n]!.simulateOpen();
    expect(transport.status).toBe('open');
    expect(transport.attempt).toBe(0);
  });
});

describe('WebSocketRemoteTransport: open() during a reconnect', () => {
  it('during backoff does not spawn a second socket; it resolves on the next open', async () => {
    const transport = defaultTransport();
    const opened = transport.open();
    instances[0]!.simulateOpen();
    await opened;

    instances[0]!.simulateClose();
    expect(instances).toHaveLength(1);
    // The hook's open effect re-runs on a role/playerId/displayName change;
    // it used to spawn a socket next to the one the timer was about to.
    const again = transport.open();
    expect(instances).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(250);
    expect(instances).toHaveLength(2);
    expect(liveInstances()).toHaveLength(1);

    instances[1]!.simulateOpen();
    await again;
    expect(transport.status).toBe('open');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(instances).toHaveLength(2);
  });

  it('while a socket is CONNECTING after a drop does not spawn a second one', async () => {
    const transport = defaultTransport();
    const opened = transport.open();
    instances[0]!.simulateOpen();
    await opened;
    instances[0]!.simulateClose();
    await vi.advanceTimersByTimeAsync(250);
    expect(instances).toHaveLength(2);

    const again = transport.open();
    expect(instances).toHaveLength(2);
    instances[1]!.simulateOpen();
    await again;
    expect(transport.status).toBe('open');
  });

  it('during backoff rejects when close() ends the loop first', async () => {
    const transport = defaultTransport();
    const opened = transport.open();
    instances[0]!.simulateOpen();
    await opened;
    instances[0]!.simulateClose();
    const again = transport.open();
    transport.close();
    await expect(again).rejects.toThrow(/closed/);
    expect(instances).toHaveLength(1);
  });
});

describe('WebSocketRemoteTransport: browser wake events', () => {
  let globals: ReturnType<typeof stubBrowserGlobals>;

  beforeEach(() => {
    globals = stubBrowserGlobals();
  });

  afterEach(() => {
    globals.restore();
  });

  let current: WebSocketRemoteTransport | null = null;
  /** The transport `openAndDrop()` built (the mock instances don't know their owner). */
  const transportOf = (_ws: MockWebSocket): WebSocketRemoteTransport => current!;

  async function openAndDrop(): Promise<WebSocketRemoteTransport> {
    const transport = defaultTransport();
    current = transport;
    const opened = transport.open();
    instances[0]!.simulateOpen();
    await opened;
    instances[0]!.simulateClose();
    expect(transport.status).toBe('reconnecting');
    return transport;
  }

  it("window 'offline' drops an open socket at once; the 'online' after it reconnects (F1)", async () => {
    const transport = defaultTransport();
    current = transport;
    const opened = transport.open();
    instances[0]!.simulateOpen();
    await opened;
    expect(transport.status).toBe('open');
    // DevTools' offline emulation, or a real outage the socket has not
    // noticed yet: the socket never reports a close.
    globals.win.dispatchEvent(new Event('offline'));
    expect(transport.status).toBe('reconnecting');
    expect(instances[0]!.readyState).toBe(MockWebSocket.CLOSED);
    globals.win.dispatchEvent(new Event('online'));
    expect(instances).toHaveLength(2);
    instances[1]!.simulateOpen();
    expect(transport.status).toBe('open');
    // 'offline' while not open is inert.
    transport.close();
    globals.win.dispatchEvent(new Event('offline'));
    expect(instances).toHaveLength(2);
  });

  it("window 'online' during backoff spawns an attempt immediately", async () => {
    await openAndDrop();
    expect(instances).toHaveLength(1);
    globals.win.dispatchEvent(new Event('online'));
    expect(instances).toHaveLength(2);
    // The backoff timer was cancelled; nothing more spawns.
    await vi.advanceTimersByTimeAsync(60_000);
    expect(instances).toHaveLength(2);
  });

  it("window 'online' leaves a fresh CONNECTING socket alone but aborts one stalled ≥ WAKE_STALL_MS", async () => {
    // wifi → LTE: the backoff already fired and #2 is black-holed on the dead
    // route; 'online' must not wait for the browser's connect timeout. But
    // browsers also fire 'online' LATE — often after a healthy attempt has
    // already started — so a socket that began connecting moments ago is left
    // to finish.
    await openAndDrop();
    await vi.advanceTimersByTimeAsync(250);
    expect(instances).toHaveLength(2);

    await vi.advanceTimersByTimeAsync(WAKE_STALL_MS - 1);
    globals.win.dispatchEvent(new Event('online'));
    expect(instances).toHaveLength(2); // fresh: left alone
    expect(instances[1]!.readyState).toBe(MockWebSocket.CONNECTING);

    await vi.advanceTimersByTimeAsync(1);
    globals.win.dispatchEvent(new Event('online'));
    expect(instances).toHaveLength(3); // stalled: aborted and retried
    expect(instances[1]!.readyState).toBe(MockWebSocket.CLOSED);
    expect(liveInstances()).toEqual([instances[2]]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(instances).toHaveLength(3);
  });

  it('a burst of wake events aborts a stalled socket at most once per attempt', async () => {
    await openAndDrop();
    await vi.advanceTimersByTimeAsync(250 + WAKE_STALL_MS);
    expect(instances).toHaveLength(2);
    for (let i = 0; i < 5; i++) {
      globals.win.dispatchEvent(new Event('online'));
      globals.doc.dispatchEvent(new Event('visibilitychange'));
    }
    // One abort: the replacement (#3) is left to finish, however many events
    // land on it — even once it too has been connecting past the threshold.
    expect(instances).toHaveLength(3);
    await vi.advanceTimersByTimeAsync(WAKE_STALL_MS);
    globals.win.dispatchEvent(new Event('online'));
    expect(instances).toHaveLength(3);
    expect(liveInstances()).toEqual([instances[2]]);

    // The replacement failing is a NEW attempt (backoff, attempt 2): it may
    // be aborted once again.
    instances[2]!.simulateClose();
    expect(transportOf(instances[2]!).attempt).toBe(2);
    await vi.advanceTimersByTimeAsync(500 + WAKE_STALL_MS);
    expect(instances).toHaveLength(4);
    globals.win.dispatchEvent(new Event('online'));
    expect(instances).toHaveLength(5);
    expect(liveInstances()).toEqual([instances[4]]);
  });

  it('visibilitychange → visible spawns; hidden does not', async () => {
    await openAndDrop();
    globals.doc.visibilityState = 'hidden';
    globals.doc.dispatchEvent(new Event('visibilitychange'));
    expect(instances).toHaveLength(1);
    globals.doc.visibilityState = 'visible';
    globals.doc.dispatchEvent(new Event('visibilitychange'));
    expect(instances).toHaveLength(2);
  });

  it('is inert while open', async () => {
    const transport = defaultTransport();
    const opened = transport.open();
    instances[0]!.simulateOpen();
    await opened;
    globals.win.dispatchEvent(new Event('online'));
    globals.doc.dispatchEvent(new Event('visibilitychange'));
    expect(instances).toHaveLength(1);
    expect(transport.status).toBe('open');
  });

  it('after close() neither event spawns a socket', async () => {
    const transport = await openAndDrop();
    transport.close();
    const n = instances.length;
    globals.win.dispatchEvent(new Event('online'));
    globals.doc.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(instances).toHaveLength(n);
    expect(transport.status).toBe('closed');
  });
});

describe('WebSocketRemoteTransport: the constant keepalive (D9)', () => {
  it('sends KEEPALIVE_REQUEST only while open, and never hands KEEPALIVE_RESPONSE to a handler', async () => {
    const { transport } = transportWithCapturedStatuses();
    const opened = transport.open();
    transport.keepalive(); // connecting: nothing to send yet
    expect(instances[0]!.sent).toEqual([]);
    instances[0]!.simulateOpen();
    await opened;
    const seen: unknown[] = [];
    transport.onMessage((m) => seen.push(m));
    transport.keepalive();
    expect(instances[0]!.sent).toEqual([KEEPALIVE_REQUEST]);
    instances[0]!.onmessage?.({ data: KEEPALIVE_RESPONSE });
    expect(seen).toEqual([]);
    transport.close();
  });
});

describe('WebSocketRemoteTransport: superseded by another connection (R1)', () => {
  it('a 4000 close is terminal: no reconnect is scheduled, the reason is kept, and reconnectNow() takes the seat back', async () => {
    const globals = stubBrowserGlobals();
    const { transport, statuses } = transportWithCapturedStatuses();
    const opened = transport.open();
    instances[0]!.simulateOpen();
    await opened;

    // The server closes this socket because a second tab connected as the
    // same player. Before, this scheduled a reconnect, which superseded the
    // other tab, which reconnected, …: a 250 ms ping-pong for as long as
    // both tabs lived.
    instances[0]!.readyState = MockWebSocket.CLOSED;
    instances[0]!.onclose?.({ code: SUPERSEDED_CLOSE_CODE, reason: 'superseded by reconnect' });
    expect(transport.status).toBe('error');
    expect(transport.lastClose).toEqual({ code: SUPERSEDED_CLOSE_CODE, reason: 'superseded by reconnect' });
    expect(statuses.at(-1)).toBe('error');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(instances).toHaveLength(1);

    // Wake events do not fight the other tab either.
    globals.win.dispatchEvent(new Event('online'));
    globals.doc.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(instances).toHaveLength(1);

    // The deliberate way back in.
    transport.reconnectNow();
    expect(instances).toHaveLength(2);
    expect(transport.lastClose).toBeNull();
    instances[1]!.simulateOpen();
    expect(transport.status).toBe('open');
    transport.close();
    globals.restore();
  });

  it('a 4000 close before the first open rejects open() instead of retrying', async () => {
    const { transport } = transportWithCapturedStatuses();
    const opened = transport.open();
    instances[0]!.readyState = MockWebSocket.CLOSED;
    instances[0]!.onclose?.({ code: SUPERSEDED_CLOSE_CODE, reason: 'superseded by reconnect' });
    await expect(opened).rejects.toThrow(/superseded/);
    expect(instances).toHaveLength(1);
  });

  it('any other close code still reconnects, and lastClose says which', async () => {
    const { transport } = transportWithCapturedStatuses();
    const opened = transport.open();
    instances[0]!.simulateOpen();
    await opened;
    instances[0]!.readyState = MockWebSocket.CLOSED;
    instances[0]!.onclose?.({ code: 1012, reason: 'service restart' });
    expect(transport.status).toBe('reconnecting');
    expect(transport.lastClose).toEqual({ code: 1012, reason: 'service restart' });
    await vi.advanceTimersByTimeAsync(100);
    expect(instances).toHaveLength(2);
    instances[1]!.simulateOpen();
    expect(transport.lastClose).toBeNull();
  });
});

describe('WebSocketRemoteTransport: a keepalive that goes unanswered (R2)', () => {
  it('drops the socket after KEEPALIVE_TIMEOUT_MS with no frame back, and reconnects', async () => {
    const { transport } = transportWithCapturedStatuses();
    const opened = transport.open();
    instances[0]!.simulateOpen();
    await opened;
    transport.keepalive();
    expect(instances[0]!.sent).toEqual([KEEPALIVE_REQUEST]);
    await vi.advanceTimersByTimeAsync(KEEPALIVE_TIMEOUT_MS - 1);
    expect(transport.status).toBe('open');
    await vi.advanceTimersByTimeAsync(1);
    // The dead socket is detached and closed; the loop takes over.
    expect(instances[0]!.readyState).toBe(MockWebSocket.CLOSED);
    expect(transport.status).toBe('reconnecting');
    await vi.advanceTimersByTimeAsync(100);
    expect(instances).toHaveLength(2);
  });

  it('the pong, or any other inbound frame, clears the deadline', async () => {
    const { transport } = transportWithCapturedStatuses();
    const opened = transport.open();
    instances[0]!.simulateOpen();
    await opened;
    transport.keepalive();
    await vi.advanceTimersByTimeAsync(KEEPALIVE_TIMEOUT_MS / 2);
    instances[0]!.onmessage?.({ data: KEEPALIVE_RESPONSE });
    await vi.advanceTimersByTimeAsync(KEEPALIVE_TIMEOUT_MS);
    expect(transport.status).toBe('open');
    expect(instances).toHaveLength(1);
    // A state push counts too.
    transport.keepalive();
    await vi.advanceTimersByTimeAsync(KEEPALIVE_TIMEOUT_MS / 2);
    instances[0]!.onmessage?.({ data: '{"kind":"pong","clientTimestamp":1,"serverTimestamp":2}' });
    await vi.advanceTimersByTimeAsync(KEEPALIVE_TIMEOUT_MS);
    expect(transport.status).toBe('open');
    // Two beats before an answer keep the first, stricter deadline.
    transport.keepalive();
    await vi.advanceTimersByTimeAsync(KEEPALIVE_TIMEOUT_MS / 2);
    transport.keepalive();
    await vi.advanceTimersByTimeAsync(KEEPALIVE_TIMEOUT_MS / 2);
    expect(transport.status).toBe('reconnecting');
  });

  it('the tab coming back to the foreground sends a keepalive at once while open', async () => {
    const globals = stubBrowserGlobals();
    const { transport } = transportWithCapturedStatuses();
    const opened = transport.open();
    instances[0]!.simulateOpen();
    await opened;
    globals.doc.visibilityState = 'hidden';
    globals.doc.dispatchEvent(new Event('visibilitychange'));
    expect(instances[0]!.sent).toEqual([]);
    globals.doc.visibilityState = 'visible';
    globals.doc.dispatchEvent(new Event('visibilitychange'));
    expect(instances[0]!.sent).toEqual([KEEPALIVE_REQUEST]);
    // And the socket that slept through it is dropped by the deadline.
    await vi.advanceTimersByTimeAsync(KEEPALIVE_TIMEOUT_MS);
    expect(transport.status).toBe('reconnecting');
    // `close()` disarms a pending deadline.
    await vi.advanceTimersByTimeAsync(100);
    instances[1]!.simulateOpen();
    transport.keepalive();
    transport.close();
    await vi.advanceTimersByTimeAsync(KEEPALIVE_TIMEOUT_MS);
    expect(transport.status).toBe('closed');
    expect(instances).toHaveLength(2);
    globals.restore();
  });
});
