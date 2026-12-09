// Seat names in the browser (V3_RELEASE_READINESS R23): the names the server
// sends label the seats; the player's own name goes out on join (and rejoin),
// and a rename from the waiting panel or Settings → Network re-sends the
// handshake with the new name without reconnecting.

import { botNamesFor } from '../../src/ui/data/names.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { RemoteApp } from '../../src/ui/RemoteApp.js';
import { NetworkTab } from '../../src/ui/components/SettingsModal/NetworkTab.js';
import { DEFAULT_SETTINGS, type SettingsSnapshot } from '../../src/ui/data/persistence.js';
import { whist } from '../../src/games/index.js';
import { dealHand, makeMatch } from '../../src/core/engine.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { projectHandFor, projectMatch } from '../../src/wire/view.js';
import { encodeServer } from '../../src/wire/serialize.js';
import { WIRE_VERSION, type SeatNames, type ServerMessage } from '../../src/wire/types.js';
import { installMockWebSocket, instances, lastSent, type MockWebSocket } from './mockWebSocket.js';

const base: SettingsSnapshot = {
  ...DEFAULT_SETTINGS,
  mode: 'remote',
  remoteUrl: 'wss://lobby.example/match/whist/room-names/ws?bots=1',
  remoteRole: 'seated',
};

const match = makeMatch(whist);
const hand = dealHand(whist, match, mulberry32(5));
const seat = 2 as const;
const view = projectHandFor(hand, seat);

let restore: () => void = () => {};
beforeEach(() => {
  restore = installMockWebSocket();
  vi.useFakeTimers();
  window.localStorage.clear();
  window.sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  restore();
});

const deliver = (ws: MockWebSocket, msg: ServerMessage): void => {
  act(() => ws.onmessage?.({ data: encodeServer(msg) }));
};
const welcome = (seatNames: SeatNames, dealt = true): ServerMessage => ({
  kind: 'welcome',
  wireVersion: WIRE_VERSION,
  seat,
  playerId: 'me',
  stateVersion: 1,
  resumed: false,
  match: projectMatch(match),
  view: dealt ? view : null,
  presence: ['connected', 'bot', 'connected', 'empty'],
  seatNames,
});

async function mount(settings: SettingsSnapshot, onChangeSettings?: (s: SettingsSnapshot) => void) {
  const utils = render(
    <RemoteApp settings={settings} onSwitchToLocal={() => {}} {...(onChangeSettings ? { onChangeSettings } : {})} />,
  );
  await act(async () => {});
  const ws = instances.at(-1)!;
  act(() => ws.simulateOpen());
  return { ws, ...utils };
}

describe('seat names on the felt', () => {
  it('labels the other seats by the names the server sent, a house name for a bot, "Seat N" for a seat with nobody, "You" for ours', async () => {
    const { ws } = await mount(base);
    expect(lastSent(ws)).not.toHaveProperty('displayName'); // no name saved: none sent
    deliver(ws, welcome(['Ada', null, 'Me', null]));
    expect(screen.getAllByText('Ada').length).toBeGreaterThan(0);
    // Seat 2 is a bot the wire did not name: one of the house names, never "Seat 2".
    expect(screen.queryByText('Seat 2')).toBeNull();
    expect(screen.getAllByText(botNamesFor('wss://lobby.example/match/whist/room-names/ws')[1]).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Seat 4').length).toBeGreaterThan(0);
    expect(screen.queryByText('Me')).toBeNull(); // our own name reads "You"
    // A later push renames a seat.
    deliver(ws, { kind: 'state', stateVersion: 1, match: projectMatch(match), view, seatNames: ['Countess', null, 'Me', 'Dee'] });
    expect(screen.queryByText('Ada')).toBeNull();
    expect(screen.getAllByText('Countess').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Dee').length).toBeGreaterThan(0);
  });

  it('sends the saved name on join', async () => {
    const { ws } = await mount({ ...base, remoteName: '  Ada  ' });
    const join = lastSent(ws);
    expect(join.kind).toBe('join');
    if (join.kind === 'join') expect(join.displayName).toBe('Ada');
  });
});

describe('the waiting panel: set or change your name', () => {
  it('saves the name to settings, and the new settings re-send the handshake with it', async () => {
    const onChangeSettings = vi.fn();
    const { ws, rerender } = await mount(base, onChangeSettings);
    deliver(ws, welcome([null, null, null, null], false));
    expect(screen.getByText(/Waiting for (one friend|\d friends) to join|Waiting for the remaining seats/)).toBeTruthy();
    const input = screen.getByRole('textbox', { name: 'your name' });
    fireEvent.change(input, { target: { value: 'Ada' } });
    fireEvent.click(screen.getByRole('button', { name: /set name/i }));
    expect(onChangeSettings).toHaveBeenCalledWith(expect.objectContaining({ remoteName: 'Ada' }));
    // App writes the settings; RemoteApp re-renders with them and the hook
    // re-sends `join` (a bound id: the server treats it as a rename).
    const sentBefore = ws.sent.length;
    rerender(<RemoteApp settings={{ ...base, remoteName: 'Ada' }} onSwitchToLocal={() => {}} onChangeSettings={onChangeSettings} />);
    await act(async () => {});
    expect(ws.sent.length).toBe(sentBefore + 1);
    const again = lastSent(ws);
    expect(again.kind).toBe('join');
    if (again.kind === 'join') expect(again.displayName).toBe('Ada');
    expect(instances).toHaveLength(1); // no reconnect
    // The server's push shows who has arrived by name.
    deliver(ws, { kind: 'state', stateVersion: 1, match: projectMatch(match), view: null, presence: ['connected', 'empty', 'connected', 'empty'], seatNames: ['Ben', null, 'Ada', null] });
    // The seat list names who has arrived; two seats are still open.
    const seats = screen.getByRole('list', { name: 'Seats' });
    expect(seats.textContent).toContain('Ben');
    expect(seats.textContent).toContain('You (Ada)');
    expect(screen.getByText('Waiting for 2 friends to join')).toBeTruthy();
    // With a name set, the form folds into "change your name".
    fireEvent.click(screen.getByRole('button', { name: /change your name/i }));
    expect(screen.getByRole('button', { name: /rename/i })).toBeTruthy();
  });
});

describe('Settings → Network: your name', () => {
  it('shows the saved name and writes every keystroke through its setter', () => {
    const onChangeRemoteName = vi.fn();
    render(
      <NetworkTab
        mode="remote"
        gameId="whist"
        remoteUrl=""
        lobbyUrl=""
        remoteRole="seated"
        remoteName="Ada"
        onChangeMode={() => undefined}
        onChangeRemoteName={onChangeRemoteName}
        onChangeRemoteUrl={() => undefined}
        onChangeLobbyUrl={() => undefined}
        onChangeRemoteRole={() => undefined}
        onChangeRemoteRoom={() => undefined}
      />,
    );
    const input = screen.getByLabelText('Your name') as HTMLInputElement;
    expect(input.value).toBe('Ada');
    fireEvent.change(input, { target: { value: 'Ada L' } });
    expect(onChangeRemoteName).toHaveBeenCalledWith('Ada L');
  });
});
