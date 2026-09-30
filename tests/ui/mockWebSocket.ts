// Controllable stand-in for the browser `WebSocket`, shared by the transport
// state-machine tests (node env) and the RemoteApp component tests (jsdom).
//
// The transport references the bare `WebSocket` global, so the mock is
// installed on `globalThis` — BEFORE any render in jsdom, which ships a real
// WebSocket that would otherwise try to reach `ws://test`. Instances are
// recorded in construction order so a test can count sockets and drive each
// one through open / close / message by hand. No frames are sent by the mock
// itself; `sent` captures what the transport wrote.
//
// The liveness dials (V3_RELEASE_READINESS §5.1) are the mock's defaults:
// it never answers a keepalive (a swallowed ping) and never closes on its own
// (a close frame that never arrives), so a test that advances the fake clock
// past KEEPALIVE_TIMEOUT_MS sees the transport give up on a dead socket;
// `simulateClose(code, reason)` delivers a late close with any code (4000 is
// the superseded case).

import { expect } from 'vitest';
import type { ClientMessage } from '../../src/wire/types.js';
import { decodeClient } from '../../src/wire/serialize.js';

type Instance = MockWebSocket;
export const instances: Instance[] = [];

export class MockWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;

  public readyState: number = MockWebSocket.CONNECTING;
  public onopen: ((ev?: unknown) => void) | null = null;
  public onmessage: ((ev: { data: unknown }) => void) | null = null;
  public onerror: ((ev?: unknown) => void) | null = null;
  public onclose: ((ev?: { code?: number; reason?: string }) => void) | null = null;
  /** Every frame the transport wrote, in order. */
  public readonly sent: string[] = [];

  constructor(public url: string) {
    instances.push(this);
  }

  send(data: string): void {
    this.sent.push(data);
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

  simulateClose(code?: number, reason?: string): void {
    if (this.readyState === MockWebSocket.CLOSED) return;
    this.readyState = MockWebSocket.CLOSED;
    this.onclose?.(code === undefined ? undefined : { code, ...(reason === undefined ? {} : { reason }) });
  }

  simulateError(): void {
    this.onerror?.();
  }
}

/**
 * Install the mock as `globalThis.WebSocket` and clear the instance log.
 * Returns a function that restores whatever was there before.
 */
export function installMockWebSocket(): () => void {
  instances.length = 0;
  const original = globalThis.WebSocket;
  (globalThis as unknown as { WebSocket: typeof MockWebSocket }).WebSocket = MockWebSocket;
  return () => {
    if (original !== undefined) {
      (globalThis as unknown as { WebSocket: typeof globalThis.WebSocket }).WebSocket = original;
    }
  };
}

/** Sockets not yet closed — CONNECTING or OPEN. */
export function liveInstances(): MockWebSocket[] {
  return instances.filter((i) => i.readyState !== MockWebSocket.CLOSED);
}

/** The last frame the transport wrote to `ws`, decoded as a client message. */
export function lastSent(ws: MockWebSocket): ClientMessage {
  const raw = ws.sent.at(-1);
  expect(raw).toBeDefined();
  const result = decodeClient(raw!);
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error('unreachable');
  return result.value;
}
