// NetworkTab: creating a match sets the room URL and the join role in ONE
// settings write.
//
// Regression: the tab called `onChangeRemoteUrl(wsUrl)` and then
// `onChangeRemoteRole('seated')`. Both SettingsModal setters spread the same
// `settings` closure and App's `setSettings` replaces the snapshot, so the
// second write carried the OLD remoteUrl and silently undid the first — the
// invite link showed, but "Room URL" stayed unset and "go to the table"
// connected to nothing.
//
// And Remote mode needs a room: with no room URL its button is disabled
// (pressed early, it used to open a table that could never connect).

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { NetworkTab } from '../../src/ui/components/SettingsModal/NetworkTab.js';

const WS = 'ws://127.0.0.1:8787/match/whist/abc123/ws?bots=3';

describe('NetworkTab: create match', () => {
  it('writes room URL + role together, never through the single-field setters', async () => {
    const fetchStub = vi.fn(async () => ({
      ok: true,
      status: 200,
      statusText: 'OK',
      text: async () => '',
      json: async () => ({ matchId: 'abc123', url: WS }),
    }));
    const g = globalThis as unknown as { fetch: unknown };
    const savedFetch = g.fetch;
    g.fetch = fetchStub;
    const onChangeRemoteUrl = vi.fn();
    const onChangeRemoteRole = vi.fn();
    const onChangeRemoteRoom = vi.fn();
    try {
      render(
        <NetworkTab
          mode="local"
          gameId="whist"
          remoteUrl=""
          lobbyUrl="http://127.0.0.1:8787"
          remoteRole="spectator"
          onChangeMode={() => undefined}
          onChangeRemoteUrl={onChangeRemoteUrl}
          onChangeLobbyUrl={() => undefined}
          onChangeRemoteRole={onChangeRemoteRole}
          onChangeRemoteRoom={onChangeRemoteRoom}
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: /create whist match/i }));
      const invite = await screen.findByLabelText('Invite link');
      expect((invite as HTMLInputElement).value).toContain('#join?');
      expect((invite as HTMLInputElement).value).toContain(encodeURIComponent(WS));
      // The spectator link is offered alongside.
      const watch = screen.getByLabelText('Spectator link') as HTMLInputElement;
      expect(watch.value).toContain('role=spectator');

      expect(onChangeRemoteRoom).toHaveBeenCalledTimes(1);
      expect(onChangeRemoteRoom).toHaveBeenCalledWith(WS, 'seated');
      expect(onChangeRemoteUrl).not.toHaveBeenCalled();
      expect(onChangeRemoteRole).not.toHaveBeenCalled();
    } finally {
      g.fetch = savedFetch;
    }
  });
});

describe('NetworkTab: Remote needs a room', () => {
  const tab = (remoteUrl: string, onChangeMode: (m: 'local' | 'remote') => void) => (
    <NetworkTab
      mode="local"
      gameId="whist"
      remoteUrl={remoteUrl}
      lobbyUrl="http://127.0.0.1:8787"
      remoteRole="seated"
      onChangeMode={onChangeMode}
      onChangeRemoteUrl={() => undefined}
      onChangeLobbyUrl={() => undefined}
      onChangeRemoteRole={() => undefined}
      onChangeRemoteRoom={() => undefined}
    />
  );

  it('disables Remote and says why while there is no room URL', () => {
    const onChangeMode = vi.fn();
    render(tab('', onChangeMode));
    const remote = screen.getByRole('button', { name: 'remote' }) as HTMLButtonElement;
    expect(remote.disabled).toBe(true);
    fireEvent.click(remote);
    expect(onChangeMode).not.toHaveBeenCalled();
    expect(screen.getByText(/Remote needs a table/)).toBeTruthy();
  });

  it('enables Remote once a room URL is set', () => {
    const onChangeMode = vi.fn();
    render(tab(WS, onChangeMode));
    fireEvent.click(screen.getByRole('button', { name: 'remote' }));
    expect(onChangeMode).toHaveBeenCalledWith('remote');
    expect(screen.queryByText(/Remote needs a table/)).toBeNull();
  });
});
