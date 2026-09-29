// RemoteApp's two dead ends, and the way out of each (V3_RELEASE_READINESS
// R1 / R6):
//   - another tab or app took this player's place: the transport stops on
//     the server's 4000 close, the banner says so, and "take over here"
//     reconnects on purpose (which supersedes the other tab in turn);
//   - a room that never answers (purged after a day, a wrong address): after
//     DEAD_ROOM_ATTEMPTS first connects with no welcome the banner says the
//     table isn't reachable and offers a way back to local play.
//
// The mock WebSocket is installed on globalThis before any render because
// jsdom ships a real one.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { DEAD_ROOM_ATTEMPTS, RemoteApp } from '../../src/ui/RemoteApp.js';
import { DEFAULT_SETTINGS, type SettingsSnapshot } from '../../src/ui/data/persistence.js';
import { SUPERSEDED_CLOSE_CODE } from '../../src/ui/data/remoteTransport.js';
import { whist } from '../../src/games/index.js';
import { dealHand, makeMatch } from '../../src/core/engine.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { projectHandFor, projectMatch } from '../../src/wire/view.js';
import { encodeServer } from '../../src/wire/serialize.js';
import { WIRE_VERSION, type ServerMessage } from '../../src/wire/types.js';
import { MockWebSocket, installMockWebSocket, instances, lastSent, liveInstances } from './mockWebSocket.js';

const settings: SettingsSnapshot = {
  ...DEFAULT_SETTINGS,
  mode: 'remote',
  remoteUrl: 'wss://lobby.example/match/whist/room-r/ws?bots=3',
  remoteRole: 'seated',
};

const match = makeMatch(whist);
const hand = dealHand(whist, match, mulberry32(5));
const seat = hand.phase.kind === 'playing' ? hand.phase.currentPlayer : 0;
const view = projectHandFor(hand, seat);
const welcome: ServerMessage = {
  kind: 'welcome',
  wireVersion: WIRE_VERSION,
  seat,
  playerId: 'me',
  stateVersion: 1,
  resumed: false,
  match: projectMatch(match),
  view,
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

const deliver = (ws: MockWebSocket, msg: ServerMessage): void => {
  act(() => ws.onmessage?.({ data: encodeServer(msg) }));
};

describe('RemoteApp: superseded by another tab (R1)', () => {
  it('stops on the 4000 close, says so, and "take over here" reconnects and rejoins', async () => {
    render(<RemoteApp settings={settings} onSwitchToLocal={() => {}} />);
    await act(async () => {});
    const ws0 = instances[0]!;
    act(() => ws0.simulateOpen());
    deliver(ws0, welcome);
    expect(screen.getByText(/^live$/)).toBeTruthy();

    // The server closes this socket: a second tab connected as this player.
    act(() => {
      ws0.readyState = MockWebSocket.CLOSED;
      ws0.onclose?.({ code: SUPERSEDED_CLOSE_CODE, reason: 'superseded by reconnect' });
    });
    expect(screen.getByText(/open in another tab or app/i)).toBeTruthy();
    expect(screen.queryByText(/Reconnecting/)).toBeNull();
    // Nothing spawns on its own: the other tab keeps the seat.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(instances).toHaveLength(1);
    expect(liveInstances()).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: /take over here/i }));
    expect(instances).toHaveLength(2);
    const ws1 = instances[1]!;
    act(() => ws1.simulateOpen());
    // Back with the seat binding the server kept: a rejoin, not a fresh join.
    expect(lastSent(ws1).kind).toBe('rejoin');
    deliver(ws1, { ...welcome, resumed: true });
    expect(screen.getByText(/^live$/)).toBeTruthy();
    expect(screen.queryByText(/open in another tab/i)).toBeNull();
  });
});

describe('RemoteApp: a room that never answers (R6)', () => {
  it(`after ${DEAD_ROOM_ATTEMPTS} failed first connects the banner offers a new table, which leaves the room`, async () => {
    const onLeaveRoom = vi.fn();
    render(<RemoteApp settings={settings} onSwitchToLocal={() => {}} onLeaveRoom={onLeaveRoom} />);
    await act(async () => {});
    // Every connect fails at once (a purged room answers 404 to the upgrade).
    for (let i = 0; i < DEAD_ROOM_ATTEMPTS; i++) {
      act(() => instances.at(-1)!.simulateClose());
      await act(async () => {
        await vi.advanceTimersByTimeAsync(20_000);
      });
    }
    expect(screen.getByText(/isn't reachable/i)).toBeTruthy();
    // Both ways out are offered: keep trying, or give up on this room.
    expect(screen.getByRole('button', { name: /keep trying/i })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /start a new table/i }));
    expect(onLeaveRoom).toHaveBeenCalledTimes(1);
    // The transport is closed for good: no further sockets.
    const count = instances.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(instances).toHaveLength(count);
    expect(liveInstances()).toHaveLength(0);
  });

  it('a room that answered once is a reconnect, never "unreachable"', async () => {
    render(<RemoteApp settings={settings} onSwitchToLocal={() => {}} />);
    await act(async () => {});
    const ws0 = instances[0]!;
    act(() => ws0.simulateOpen());
    deliver(ws0, welcome);
    for (let i = 0; i < DEAD_ROOM_ATTEMPTS + 2; i++) {
      act(() => instances.at(-1)!.simulateClose());
      await act(async () => {
        await vi.advanceTimersByTimeAsync(20_000);
      });
    }
    expect(screen.getByText(/Reconnecting… \(attempt \d+\)/)).toBeTruthy();
    expect(screen.queryByText(/isn't reachable/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /start a new table/i })).toBeNull();
  });
});
