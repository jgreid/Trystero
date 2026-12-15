// RemoteApp's failure states and parity with local mode (V3_HARDENING_PLAN
// E3 / E4 / E5 / E6):
//   - server errors read as words, with the action that helps: "reload" for a
//     version mismatch, "watch instead" for a full table; stale-state is never
//     shown; an error clears on the next state push, not on a keepalive pong;
//   - a move made while disconnected says "will send when reconnected" and can
//     be cancelled;
//   - Settings opens from the remote header (and `,`), with the game locked to
//     the room's;
//   - "copy diagnostics" copies the build, the room and a player tag — never the id,
//     and "report a problem" opens an issue pre-filled with the same block.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { RemoteApp } from '../../src/ui/RemoteApp.js';
import { DEFAULT_SETTINGS, type SettingsSnapshot } from '../../src/ui/data/persistence.js';
import { playerTag } from '../../src/ui/data/diagnostics.js';
import { playerTag as workerPlayerTag } from '../../worker/src/log.js';
import { whist } from '../../src/games/index.js';
import { dealHand, makeMatch } from '../../src/core/engine.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { projectHandFor, projectMatch } from '../../src/wire/view.js';
import { encodeServer } from '../../src/wire/serialize.js';
import { WIRE_VERSION, type ServerMessage } from '../../src/wire/types.js';
import { installMockWebSocket, instances, liveInstances, type MockWebSocket } from './mockWebSocket.js';

const settings: SettingsSnapshot = {
  ...DEFAULT_SETTINGS,
  mode: 'remote',
  remoteUrl: 'wss://lobby.example/match/whist/room-ux/ws?bots=2',
  remoteRole: 'seated',
};

const match = makeMatch(whist);
const hand = dealHand(whist, match, mulberry32(5));
const seat = hand.phase.kind === 'playing' ? hand.phase.currentPlayer : 0;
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
  vi.unstubAllGlobals();
  restore();
});

const deliver = (ws: MockWebSocket, msg: ServerMessage): void => {
  act(() => ws.onmessage?.({ data: encodeServer(msg) }));
};
const welcome = (stateVersion = 1): ServerMessage => ({
  kind: 'welcome',
  wireVersion: WIRE_VERSION,
  seat,
  playerId: 'me',
  stateVersion,
  resumed: false,
  match: projectMatch(match),
  view,
});
const error = (code: string, seq?: number): ServerMessage =>
  ({ kind: 'error', code, message: `raw ${code} text`, ...(seq !== undefined ? { seq } : {}) }) as ServerMessage;

async function mount(props: Partial<Parameters<typeof RemoteApp>[0]> = {}) {
  render(<RemoteApp settings={settings} onSwitchToLocal={() => {}} {...props} />);
  await act(async () => {});
  const ws = instances.at(-1)!;
  act(() => ws.simulateOpen());
  return ws;
}

describe('RemoteApp: server errors in words (E4)', () => {
  it('a version mismatch says a new version is out and offers a reload', async () => {
    const ws = await mount();
    deliver(ws, error('wire-version-mismatch'));
    expect(screen.getByText('A new version of Trystero is available.')).toBeTruthy();
    expect(screen.queryByText(/raw wire-version-mismatch/)).toBeNull();
    const reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload });
    fireEvent.click(screen.getByRole('button', { name: 'reload' }));
    // Through data/offline.ts `reloadToLatest` (a lazy import): with no service worker here, a plain reload.
    await vi.waitFor(() => expect(reload).toHaveBeenCalled());
  });

  it('a full table offers "watch instead", which switches this tab to spectating', async () => {
    const onChangeSettings = vi.fn();
    const ws = await mount({ onChangeSettings });
    deliver(ws, error('table-full'));
    expect(screen.getByText(/^This table is full\./)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'watch instead' }));
    expect(onChangeSettings).toHaveBeenCalledWith(expect.objectContaining({ remoteRole: 'spectator' }));
    expect(screen.queryByText(/^This table is full\./)).toBeNull();
  });

  it('never shows stale-state; an error survives a pong and clears on the next state', async () => {
    const ws = await mount();
    deliver(ws, welcome());
    deliver(ws, error('stale-state', 0));
    expect(screen.queryByText(/stale/)).toBeNull();
    expect(screen.queryByRole('status', { name: /refused/ })).toBeNull();
    deliver(ws, error('illegal-move', 1));
    expect(screen.getByText("That move isn't allowed here.")).toBeTruthy();
    deliver(ws, { kind: 'pong', clientTimestamp: 1, serverTimestamp: 2 });
    expect(screen.getByText("That move isn't allowed here.")).toBeTruthy();
    deliver(ws, { kind: 'state', stateVersion: 1, match: projectMatch(match), view });
    expect(screen.queryByText("That move isn't allowed here.")).toBeNull();
  });
});

describe('RemoteApp: a move made while disconnected (E3)', () => {
  it('says it will send on reconnect, and can be cancelled', async () => {
    const ws = await mount();
    deliver(ws, welcome());
    // The socket dies under the click: the send throws, so the hook queues
    // the move for the reconnect instead of losing it.
    ws.send = () => {
      throw new Error('socket gone');
    };
    fireEvent.click(screen.queryAllByRole('button', { name: /^Play / })[0]!);
    act(() => ws.simulateClose());
    expect(screen.getByText(/will send when reconnected/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'cancel' }));
    expect(screen.queryByText(/will send when reconnected/i)).toBeNull();
    // The reconnect at the same version flushes nothing: the move was cancelled.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
    });
    const ws2 = liveInstances().at(-1)!;
    expect(ws2).not.toBe(ws);
    act(() => ws2.simulateOpen());
    deliver(ws2, welcome());
    expect(ws2.sent.map((f) => (JSON.parse(f) as { kind: string }).kind)).toEqual(['rejoin']);
  });
});

describe('RemoteApp: Settings and diagnostics (E5 / E6)', () => {
  it('opens Settings from the header and with `,`; the game is the room\'s', async () => {
    // The modal is a lazy chunk; findBy* polls on timers, so use real ones.
    vi.useRealTimers();
    await mount();
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    await act(async () => {});
    const dialog = await screen.findByRole('dialog', { name: 'Settings' });
    fireEvent.click(screen.getAllByRole('button', { name: /^game$/i }).at(-1)!);
    expect(dialog.textContent).toContain('This room plays Whist.');
    expect(screen.queryByRole('combobox')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog', { name: 'Settings' })).toBeNull();
    fireEvent.keyDown(window, { key: ',' });
    await act(async () => {});
    expect(await screen.findByRole('dialog', { name: 'Settings' })).toBeTruthy();
  });

  it('"copy diagnostics" copies the build, the room and a player tag — never the id', async () => {
    const writeText = vi.fn(async (_text: string) => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const ws = await mount();
    deliver(ws, welcome());
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'copy diagnostics' }));
    });
    const text = String(writeText.mock.calls[0]?.[0]);
    const id = new URL(ws.url).searchParams.get('playerId')!;
    expect(text).toContain('trystero: ');
    expect(text).toContain('(test)');
    expect(text).toContain('room: wss://lobby.example/match/whist/room-ux/ws');
    expect(text).toContain(`page: ${window.location.origin}`);
    expect(text).toContain(`player: ${playerTag(id)}`);
    expect(text).toContain(`seat: seat ${seat + 1}`);
    expect(text).not.toContain(id);
    // The same tag the Worker logs, so a report can be found in `wrangler tail`.
    expect(playerTag(id)).toBe(workerPlayerTag(id));
    expect(screen.getByRole('button', { name: 'copied!' })).toBeTruthy();
    // "report a problem" (G2) opens a new issue carrying the same block.
    const link = screen.getByRole('link', { name: 'report a problem' }) as HTMLAnchorElement;
    fireEvent.click(link);
    const body = new URL(link.href).searchParams.get('body')!;
    expect(body).toContain(`player: ${playerTag(id)}`);
    expect(body).not.toContain(id);
  });
});
