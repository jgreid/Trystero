// Reconnect-with-backoff behavior of WebSocketRemoteTransport.
//
// The transport doesn't talk to a real server in these tests — we shim
// `globalThis.WebSocket` with a controllable MockWebSocket and drive it
// through connect / drop / reconnect cycles with fake timers. The wire
// layer is bypassed (we don't send any frames); these tests pin the
// state-machine semantics.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  WebSocketRemoteTransport,
  type TransportStatus,
} from '../../src/ui/data/remoteTransport.js';

// ─── MockWebSocket harness ──────────────────────────────────────────────────

type Instance = MockWebSocket;
const instances: Instance[] = [];

class MockWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;

  public readyState: number = MockWebSocket.CONNECTING;
  public onopen: ((ev?: unknown) => void) | null = null;
  public onmessage: ((ev: { data: unknown }) => void) | null = null;
  public onerror: ((ev?: unknown) => void) | null = null;
  public onclose: ((ev?: unknown) => void) | null = null;

  constructor(public url: string) {
    instances.push(this);
  }

  send(_data: string): void {
    /* not exercised here */
  }

  close(): void {
    if (this.readyState === MockWebSocket.CLOSED) return;
    this.readyState = MockWebSocket.CLOSED;
    // Note: the production transport sets `intentionalClose = true` before
    // calling close(), so its onclose handler is a no-op on this path. We
    // still fire the event for symmetry.
    this.onclose?.();
  }

  // Test helpers — drive the mock from the outside.
  simulateOpen(): void {
    this.readyState = MockWebSocket.OPEN;
    this.onopen?.();
  }

  simulateClose(): void {
    if (this.readyState === MockWebSocket.CLOSED) return;
    this.readyState = MockWebSocket.CLOSED;
    this.onclose?.();
  }

  simulateError(): void {
    this.onerror?.();
  }
}

let originalWebSocket: typeof globalThis.WebSocket | undefined;

beforeEach(() => {
  instances.length = 0;
  originalWebSocket = globalThis.WebSocket;
  (globalThis as unknown as { WebSocket: typeof MockWebSocket }).WebSocket = MockWebSocket;
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  if (originalWebSocket !== undefined) {
    (globalThis as unknown as { WebSocket: typeof globalThis.WebSocket }).WebSocket =
      originalWebSocket;
  }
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
