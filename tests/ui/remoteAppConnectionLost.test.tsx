// RemoteApp's "Connection lost" banner: the transport has given up (a finite
// `maxAttempts` — never the production default of Infinity, so the module is
// mocked to build every transport with `maxAttempts: 1`), the banner shows
// the lost copy with the same Reconnect-now button, and the button restarts
// the loop as attempt 1.
//
// The mock WebSocket is installed on globalThis before any render because
// jsdom ships a real one.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import './setup.js';
import { RemoteApp } from '../../src/ui/RemoteApp.js';
import { DEFAULT_SETTINGS, type SettingsSnapshot } from '../../src/ui/data/persistence.js';
import type * as TransportModule from '../../src/ui/data/remoteTransport.js';
import { MockWebSocket, installMockWebSocket, instances, lastSent, liveInstances } from './mockWebSocket.js';

vi.mock('../../src/ui/data/remoteTransport.js', async (importOriginal) => {
  const mod = await importOriginal<typeof TransportModule>();
  class OneShot extends mod.WebSocketRemoteTransport {
    constructor(url: string) {
      super(url, { initialDelayMs: 100, jitter: 0, maxAttempts: 1 });
    }
  }
  return { ...mod, WebSocketRemoteTransport: OneShot };
});

const settings: SettingsSnapshot = {
  ...DEFAULT_SETTINGS,
  mode: 'remote',
  remoteUrl: 'ws://test/match/whist/room-a/ws',
  remoteRole: 'seated',
};

let restore: () => void = () => {};

beforeEach(() => {
  restore = installMockWebSocket();
  vi.useFakeTimers();
  window.sessionStorage.clear();
  window.localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  restore();
});

describe('RemoteApp: the transport gives up', () => {
  it("shows 'Connection lost' with a Reconnect-now button that restarts the loop", async () => {
    render(<RemoteApp settings={settings} onSwitchToLocal={() => {}} />);
    await act(async () => {});
    const ws0 = instances[0]!;
    act(() => ws0.simulateOpen());

    // Drop; the single allowed attempt also fails → 'error'.
    act(() => ws0.simulateClose());
    expect(screen.getByText(/Reconnecting… \(attempt 1\)/)).toBeTruthy();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });
    expect(instances).toHaveLength(2);
    act(() => instances[1]!.simulateClose());

    expect(screen.getByText('Connection lost')).toBeTruthy();
    expect(screen.queryByText(/Reconnecting/)).toBeNull();
    // 'error' is recoverable, so the button is offered (it is withheld only on
    // the terminal 'closed').
    expect(screen.getByRole('button', { name: /reconnect now/i })).toBeTruthy();
    expect(liveInstances()).toHaveLength(0);
    // Nothing spawns on its own any more.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(instances).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: /reconnect now/i }));
    expect(instances).toHaveLength(3);
    expect(liveInstances()).toHaveLength(1);
    expect(instances[2]!.readyState).toBe(MockWebSocket.CONNECTING);
    expect(screen.queryByText('Connection lost')).toBeNull();
    expect(screen.getByText(/Reconnecting… \(attempt 1\)/)).toBeTruthy();

    // No welcome ever landed on this session, so the fresh socket gets the
    // initial handshake, not a rejoin.
    act(() => instances[2]!.simulateOpen());
    expect(lastSent(instances[2]!).kind).toBe('join');
    expect(screen.queryByText(/Reconnecting/)).toBeNull();
  });
});
