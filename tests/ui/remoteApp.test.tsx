// RemoteApp session controls (wire v3, V3_HARDENING_PLAN B3 / B4 / B7):
//   - "leave table" sends `leave` and hands control back to the app;
//   - "end match" asks once, inline, before sending `abandon`;
//   - an abandoned match reads as ended early, hides the dock, and a later
//     drop closes the transport instead of reconnecting into the next match;
//   - "play again" creates a fresh room on the room's own lobby with the same
//     bot count and moves the tab into it;
//   - a reopened invite (a new tab: fresh sessionStorage) uses the same
//     player id, so it reclaims the seat.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { RemoteApp } from '../../src/ui/RemoteApp.js';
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
  remoteUrl: 'wss://lobby.example/match/whist/room-a/ws?bots=2',
  remoteRole: 'seated',
  lobbyUrl: '',
};

const match = makeMatch(whist);
const hand = dealHand(whist, match, mulberry32(5));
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
  vi.unstubAllGlobals();
  restore();
});

const deliver = (ws: MockWebSocket, msg: ServerMessage): void => {
  act(() => ws.onmessage?.({ data: encodeServer(msg) }));
};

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

async function mountWelcomed(props: Partial<Parameters<typeof RemoteApp>[0]> = {}) {
  const utils = render(<RemoteApp settings={settings} onSwitchToLocal={() => {}} {...props} />);
  await act(async () => {});
  const ws = instances.at(-1)!;
  act(() => ws.simulateOpen());
  deliver(ws, welcome);
  return { ws, ...utils };
}

const abandonedBy = (by: number): ServerMessage[] => [
  {
    kind: 'state',
    stateVersion: 2,
    match: { ...projectMatch(match), winners: [] },
    view,
  },
  { kind: 'matchOver', winners: [], finalScores: [0, 0, 0, 0], reason: 'abandoned', abandonedBy: by as 0 },
];

describe('RemoteApp: leave and end match', () => {
  it('"leave table" sends leave and returns control to the app', async () => {
    const onLeaveRoom = vi.fn();
    const { ws } = await mountWelcomed({ onLeaveRoom });
    fireEvent.click(screen.getByRole('button', { name: 'leave table' }));
    expect(ws.sent.map((raw) => JSON.parse(raw) as { kind: string }).some((m) => m.kind === 'leave')).toBe(true);
    expect(onLeaveRoom).toHaveBeenCalledTimes(1);
  });

  it('"end match" confirms inline before sending abandon', async () => {
    const { ws } = await mountWelcomed();
    fireEvent.click(screen.getByRole('button', { name: 'end match' }));
    // Nothing sent yet; the confirm can be backed out of.
    expect(lastSent(ws).kind).toBe('join');
    fireEvent.click(screen.getByRole('button', { name: 'keep playing' }));
    expect(screen.queryByRole('button', { name: 'yes, end it' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'end match' }));
    fireEvent.click(screen.getByRole('button', { name: 'yes, end it' }));
    expect(lastSent(ws)).toMatchObject({ kind: 'abandon' });
  });

  it('an abandoned match reads as ended early; a later drop does not reconnect', async () => {
    const { ws } = await mountWelcomed();
    const bySomeoneElse = ((seat + 1) % 4) as number;
    for (const m of abandonedBy(bySomeoneElse)) deliver(ws, m);
    expect(screen.getByText(`Match ended early by Seat ${bySomeoneElse + 1}.`)).toBeTruthy();
    expect(screen.queryAllByRole('button', { name: /^Play / })).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'end match' })).toBeNull();
    // The Worker releases the finished room: the socket closes. No retry.
    const before = instances.length;
    act(() => ws.simulateClose());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(instances.length).toBe(before);
    expect(liveInstances()).toHaveLength(0);
    expect(screen.queryByText(/Reconnecting|Connection lost/)).toBeNull();
    expect(screen.getByText(`Match ended early by Seat ${bySomeoneElse + 1}.`)).toBeTruthy();
  });

  it('says "You ended the match." to the player who abandoned', async () => {
    const { ws } = await mountWelcomed();
    for (const m of abandonedBy(seat)) deliver(ws, m);
    expect(screen.getByText('You ended the match.')).toBeTruthy();
  });

  it('names the seat that ended the match when a name is set', async () => {
    const { ws } = await mountWelcomed();
    const by = ((seat + 1) % 4) as 0 | 1 | 2 | 3;
    const seatNames: [string | null, string | null, string | null, string | null] = [null, null, null, null];
    seatNames[by] = 'Zoë';
    deliver(ws, { kind: 'state', stateVersion: 2, match: { ...projectMatch(match), winners: [] }, view, seatNames });
    deliver(ws, { kind: 'matchOver', winners: [], finalScores: [0, 0, 0, 0], reason: 'abandoned', abandonedBy: by });
    expect(screen.getByText('Match ended early by Zoë.')).toBeTruthy();
  });
});

describe('RemoteApp: play again', () => {
  it('creates a fresh room on the room\'s own lobby with the same bot count and moves in', async () => {
    const fetchMock = vi.fn(async (_url: string) => ({
      ok: true,
      json: async () => ({ matchId: 'next1', url: 'wss://lobby.example/match/whist/next1/ws?bots=2' }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    const onChangeRoom = vi.fn();
    const { ws } = await mountWelcomed({ onChangeRoom });
    deliver(ws, { kind: 'state', stateVersion: 2, match: { ...projectMatch(match), winners: [seat] }, view });
    deliver(ws, { kind: 'matchOver', winners: [seat], finalScores: [0, 0, 0, 0], reason: 'complete' });
    expect(screen.getByText(/Match over — you win/)).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'play again' }));
      await Promise.resolve();
    });
    await act(async () => {});
    expect(fetchMock).toHaveBeenCalledWith('https://lobby.example/api/lobby/create-match?game=whist&bots=2');
    expect(onChangeRoom).toHaveBeenCalledWith('wss://lobby.example/match/whist/next1/ws?bots=2');
  });
});

describe('RemoteApp: identity survives a new tab (B7)', () => {
  it('a second mount with fresh sessionStorage opens the socket as the same player', async () => {
    const first = render(<RemoteApp settings={settings} onSwitchToLocal={() => {}} />);
    await act(async () => {});
    const id1 = new URL(instances.at(-1)!.url).searchParams.get('playerId');
    first.unmount();
    window.sessionStorage.clear(); // a new tab
    render(<RemoteApp settings={settings} onSwitchToLocal={() => {}} />);
    await act(async () => {});
    const id2 = new URL(instances.at(-1)!.url).searchParams.get('playerId');
    expect(id1).toMatch(/^p-/);
    expect(id2).toBe(id1);
    // Another room is another player.
    render(
      <RemoteApp
        settings={{ ...settings, remoteUrl: 'wss://lobby.example/match/whist/room-b/ws' }}
        onSwitchToLocal={() => {}}
      />,
    );
    await act(async () => {});
    expect(new URL(instances.at(-1)!.url).searchParams.get('playerId')).not.toBe(id1);
  });
});
