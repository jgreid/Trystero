// RemoteApp under React StrictMode: the transport lifecycle must survive the
// simulated unmount/remount (K4 in V3_HARDENING_PLAN).
//
// Regression: the transport was constructed during render behind a ref and
// closed (terminally) in an unmount cleanup. StrictMode's simulated unmount
// ran that cleanup, the remount's URL effect early-returned, and the hook's
// open() hit a closed transport — remote play was dead under `npm run dev`
// while the production preview (no StrictMode) was fine, so e2e never saw it.
// The transport is now born in the effect keyed on the socket URL and closed
// in its cleanup, so the simulated cycle closes an instance that never opened
// and the session only ever sees the survivor.
//
// jsdom ships a real WebSocket that would try to reach ws://test — the mock is
// installed on globalThis before any render.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StrictMode } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import './setup.js';
import { RemoteApp } from '../../src/ui/RemoteApp.js';
import { roomIdentityKey } from '../../src/ui/data/identity.js';
import { DEFAULT_SETTINGS, type SettingsSnapshot } from '../../src/ui/data/persistence.js';
import { MockWebSocket, installMockWebSocket, instances, lastSent, liveInstances } from './mockWebSocket.js';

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
  // RTL's cleanup (setup.js) unmounts first, so close() has removed the wake
  // listeners from the real jsdom window before the mock is torn down.
  vi.useRealTimers();
  restore();
});

function mount(s: SettingsSnapshot = settings) {
  return render(
    <StrictMode>
      <RemoteApp settings={s} onSwitchToLocal={() => {}} />
    </StrictMode>,
  );
}

describe('RemoteApp under StrictMode: transport lifecycle', () => {
  it('ends the mount with exactly one live socket; join goes out after open; Diagnostics reads open', async () => {
    mount();
    await act(async () => {});

    // One socket constructed — the simulated unmount closed an instance that
    // never opened, and the remount's open() on the survivor was a no-op.
    expect(instances).toHaveLength(1);
    expect(liveInstances()).toHaveLength(1);
    const ws = instances[0]!;
    const playerId = window.localStorage.getItem(roomIdentityKey(settings.remoteUrl));
    expect(playerId).not.toBeNull();
    expect(new URL(ws.url).searchParams.get('playerId')).toBe(playerId);

    act(() => ws.simulateOpen());
    expect(ws.sent).toHaveLength(1);
    expect(lastSent(ws)).toMatchObject({ kind: 'join', playerId });

    // The StatusPill also renders the raw status while not yet welcomed, so
    // scope the query to the Diagnostics panel's transport row.
    const details = screen.getByText('connection details').closest('details')!;
    expect(within(details).getByText('open')).toBeTruthy();
  });

  it('shows the banner after a drop and its button triggers an immediate attempt', async () => {
    mount();
    await act(async () => {});
    const ws = instances[0]!;
    act(() => ws.simulateOpen());

    act(() => ws.simulateClose());
    expect(screen.getByText(/Reconnecting… \(attempt 1\)/)).toBeTruthy();

    const n = instances.length;
    fireEvent.click(screen.getByRole('button', { name: /reconnect now/i }));
    // Spawned synchronously — no timer advance.
    expect(instances).toHaveLength(n + 1);
    expect(liveInstances()).toHaveLength(1);

    // The backoff timer was cancelled: nothing else spawns while the new
    // socket is still CONNECTING.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(instances).toHaveLength(n + 1);
  });

  it('the button aborts a socket still CONNECTING and opens a fresh one', async () => {
    // The state a network switch leaves the transport in: the backoff fired,
    // the new socket is black-holed. The button (and the wake events) must
    // not be dead until the browser's own connect timeout.
    mount();
    await act(async () => {});
    const ws = instances[0]!;
    act(() => ws.simulateOpen());
    act(() => ws.simulateClose());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400); // past the first backoff's jitter band
    });
    const stale = liveInstances().at(-1)!;
    expect(stale).not.toBe(ws);
    expect(stale.readyState).toBe(MockWebSocket.CONNECTING);
    const n = instances.length;

    fireEvent.click(screen.getByRole('button', { name: /reconnect now/i }));
    expect(instances).toHaveLength(n + 1);
    expect(stale.readyState).toBe(MockWebSocket.CLOSED);
    expect(liveInstances()).toEqual([instances[n]]);
    expect(screen.getByText(/Reconnecting… \(attempt 1\)/)).toBeTruthy();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(instances).toHaveLength(n + 1);
    // No welcome ever landed on this session, so the fresh socket gets the
    // initial handshake, not a rejoin.
    act(() => instances[n]!.simulateOpen());
    expect(lastSent(instances[n]!).kind).toBe('join');
  });

  it('shows "Connecting… (attempt n)" once a first connect starts failing, never "Reconnecting"', async () => {
    mount();
    await act(async () => {});
    // Before any failure: the WaitingPanel's copy alone, no banner.
    expect(screen.queryByText(/attempt/)).toBeNull();
    expect(screen.getByText('Connecting to the server…')).toBeTruthy();
    // The initial socket fails before ever opening: the transport stays
    // 'connecting' (it has never connected), but a wrong or unreachable
    // address must not look like a spinner — the retry count and the button
    // appear, worded as a first connect.
    act(() => instances[0]!.simulateClose());
    expect(screen.queryByText(/Reconnecting/)).toBeNull();
    expect(screen.getByText(/Connecting… \(attempt 1\)/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /reconnect now/i })).toBeTruthy();
  });

  it('a URL change swaps transports and the new socket gets join, not rejoin', async () => {
    const { rerender } = mount();
    await act(async () => {});
    act(() => instances[0]!.simulateOpen());

    rerender(
      <StrictMode>
        <RemoteApp
          settings={{ ...settings, remoteUrl: 'ws://test/match/whist/room-b/ws' }}
          onSwitchToLocal={() => {}}
        />
      </StrictMode>,
    );
    await act(async () => {});

    expect(instances[0]!.readyState).toBe(MockWebSocket.CLOSED);
    const live = liveInstances();
    expect(live).toHaveLength(1);
    expect(live[0]!.url).toContain('room-b');

    act(() => live[0]!.simulateOpen());
    expect(live[0]!.sent).toHaveLength(1);
    expect(lastSent(live[0]!).kind).toBe('join');
  });

  it('unmount closes the live socket and nothing respawns', async () => {
    const { unmount } = mount();
    await act(async () => {});
    act(() => instances[0]!.simulateOpen());

    unmount();
    for (const ws of instances) expect(ws.readyState).toBe(MockWebSocket.CLOSED);
    const n = instances.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(instances).toHaveLength(n);
  });
});
