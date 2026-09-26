// RemoteApp across a dropped socket (K3 in V3_HARDENING_PLAN).
//
// Component-level proof, on a real dealt view, that:
//   - the in-flight gate survives an outage and the 5 s fallback does NOT fire
//     while disconnected (it used to cancelPending() at second 5, silently
//     discarding the move the hook had queued for the reconnect);
//   - the action dock is inert while not connected, with or without a move
//     in flight (the fan's cards stop being buttons; the pickers stay mounted
//     but non-interactive, so a half-made Hearts pass survives a blip);
//   - the reopened socket's first frame is `rejoin`, and the welcome it
//     answers with clears the banner.
//
// No StrictMode here (that lifecycle is remoteAppStrictMode.test.tsx); the
// mock WebSocket is installed on globalThis before any render because jsdom
// ships a real one.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import './setup.js';
import { RemoteApp } from '../../src/ui/RemoteApp.js';
import { roomIdentityKey } from '../../src/ui/data/identity.js';
import { DEFAULT_SETTINGS, type SettingsSnapshot } from '../../src/ui/data/persistence.js';
import { whist } from '../../src/games/index.js';
import { dealHand, makeMatch } from '../../src/core/engine.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { projectHandFor, projectMatch } from '../../src/wire/view.js';
import { encodeServer } from '../../src/wire/serialize.js';
import { WIRE_VERSION, type ServerMessage } from '../../src/wire/types.js';
import { installMockWebSocket, instances, lastSent, liveInstances, type MockWebSocket } from './mockWebSocket.js';

const settings: SettingsSnapshot = {
  ...DEFAULT_SETTINGS,
  mode: 'remote',
  remoteUrl: 'ws://test/match/whist/room-a/ws',
  remoteRole: 'seated',
};

// A dealt Whist hand, viewed from the seat on turn so the fan is playable.
const match = makeMatch(whist);
const hand = dealHand(whist, match, mulberry32(5));
expect(hand.phase.kind).toBe('playing');
const seat = hand.phase.kind === 'playing' ? hand.phase.currentPlayer : 0;
const view = projectHandFor(hand, seat);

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

const deliver = (ws: MockWebSocket, msg: ServerMessage): void => {
  act(() => ws.onmessage?.({ data: encodeServer(msg) }));
};

const welcome = (resumed: boolean): ServerMessage => ({
  kind: 'welcome',
  wireVersion: WIRE_VERSION,
  seat,
  playerId: window.localStorage.getItem(roomIdentityKey(settings.remoteUrl)) ?? 'anon',
  stateVersion: 1,
  resumed,
  match: projectMatch(match),
  view,
});

async function mountOpen(): Promise<MockWebSocket> {
  render(<RemoteApp settings={settings} onSwitchToLocal={() => {}} />);
  await act(async () => {});
  const ws = instances[0]!;
  act(() => ws.simulateOpen());
  return ws;
}

const playButtons = () => screen.queryAllByRole('button', { name: /^Play / });

describe('RemoteApp: a dropped socket mid-move', () => {
  it('keeps the gate through the outage, disables the dock, sends rejoin, and only runs the 5 s fallback once connected', async () => {
    const ws0 = await mountOpen();
    deliver(ws0, welcome(false));
    expect(screen.getByText(/^live$/)).toBeTruthy();
    expect(screen.queryByText(/Reconnecting/)).toBeNull();
    expect(playButtons().length).toBeGreaterThan(0);

    // A move goes out and the gate closes.
    fireEvent.click(playButtons()[0]!);
    expect(lastSent(ws0)).toMatchObject({ kind: 'move', basedOnStateVersion: 1 });
    expect(screen.getByText(/sent — waiting for the server/)).toBeTruthy();

    // The socket drops before the server answers.
    act(() => ws0.simulateClose());
    expect(screen.getByText(/Reconnecting… \(attempt 1\)/)).toBeTruthy();
    expect(playButtons()).toHaveLength(0);

    // Past the fallback window while disconnected: the gate is still up. The
    // timer must not run here, or the hook's queued move would be discarded.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6_000);
    });
    expect(screen.getByText(/sent — waiting/)).toBeTruthy();

    // The backoff has spawned the next socket (still CONNECTING); opening it
    // re-handshakes with rejoin, and the resumed welcome clears the banner.
    const ws1 = liveInstances().at(-1)!;
    expect(ws1).not.toBe(ws0);
    act(() => ws1.simulateOpen());
    expect(lastSent(ws1)).toMatchObject({ kind: 'rejoin', lastStateVersion: 1 });
    deliver(ws1, welcome(true));
    expect(screen.getByText(/^live$/)).toBeTruthy();
    expect(screen.queryByText(/Reconnecting/)).toBeNull();
    // Same stateVersion: the gate is kept (the server never saw the move).
    expect(screen.getByText(/sent — waiting/)).toBeTruthy();

    // Now connected, the fallback re-arms and releases the gate + latch.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    expect(screen.queryByText(/sent — waiting/)).toBeNull();
    expect(playButtons().length).toBeGreaterThan(0);
    fireEvent.click(playButtons()[0]!);
    expect(lastSent(ws1)).toMatchObject({ kind: 'move', basedOnStateVersion: 1 });
  });

  it('disables the dock while reconnecting even with no move in flight', async () => {
    const ws0 = await mountOpen();
    deliver(ws0, welcome(false));
    expect(playButtons().length).toBeGreaterThan(0);

    act(() => ws0.simulateClose());
    expect(playButtons()).toHaveLength(0);

    // Past the first backoff's jitter band (250 ms ± 25%).
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    const ws1 = liveInstances().at(-1)!;
    act(() => ws1.simulateOpen());
    deliver(ws1, welcome(true));
    expect(playButtons().length).toBeGreaterThan(0);
  });
});
