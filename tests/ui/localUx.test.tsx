// Local-side pieces of V3_HARDENING_PLAN E2 / E5 / E6:
//   - every local deal has a seed: drawn from Web Crypto, or from the `seed`
//     option's stream; the hand is exactly `dealHand(…, mulberry32(dealSeed))`;
//     it rides in the snapshot and survives a revive;
//   - the crash screen shows the build and copies diagnostics with the error;
//   - "Play online" on the intro stage creates a table with the chosen number
//     of friends, and says why when the lobby refuses;
//   - App applies the theme in remote mode too, and "Play online" lands in
//     remote mode at the new room.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { useMatch } from '../../src/ui/hooks/useMatch.js';
import { ErrorBoundary } from '../../src/ui/components/ErrorBoundary.js';
import { WelcomeModal } from '../../src/ui/components/WelcomeModal.js';
import { App } from '../../src/ui/App.js';
import { DEFAULT_SETTINGS, STORAGE_KEY, sanitizeSettings, saveState } from '../../src/ui/data/persistence.js';
import { whist } from '../../src/games/index.js';
import { dealHand, makeMatch } from '../../src/core/engine.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { installMockWebSocket, liveInstances } from './mockWebSocket.js';

const HUMANS = ['human', 'human', 'human', 'human'] as const;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.documentElement.className = '';
});

describe('useMatch: every deal has a seed (E5)', () => {
  it('with `seed`, deals come from its stream and the hand is reproducible from dealSeed', () => {
    const { result } = renderHook(() => useMatch({ def: whist, seats: HUMANS, seed: 42 }));
    const expectedSeed = Math.floor(mulberry32(42).next() * 2 ** 32) >>> 0;
    expect(result.current.dealSeed).toBe(expectedSeed);
    expect(result.current.hand).toEqual(dealHand(whist, makeMatch(whist), mulberry32(expectedSeed)));
    // Same seed, same deal: a `?seed=` link reproduces the match.
    const again = renderHook(() => useMatch({ def: whist, seats: HUMANS, seed: 42 }));
    expect(again.result.current.hand).toEqual(result.current.hand);
  });

  it('without one, each deal draws a fresh 32-bit seed that still reproduces its hand', () => {
    const { result } = renderHook(() => useMatch({ def: whist, seats: HUMANS }));
    const s = result.current.dealSeed!;
    expect(Number.isInteger(s) && s >= 0 && s < 2 ** 32).toBe(true);
    expect(result.current.hand).toEqual(dealHand(whist, makeMatch(whist), mulberry32(s)));
    act(() => result.current.reset());
    expect(result.current.dealSeed).not.toBe(s);
  });

  it('the seed rides in the snapshot and survives a revive; an old save has none', () => {
    const onChange = vi.fn();
    const first = renderHook(() => useMatch({ def: whist, seats: HUMANS, seed: 7, onChange }));
    const snap = onChange.mock.calls.at(-1)![0] as { match: unknown; hand: unknown; dealSeed?: number };
    expect(snap.dealSeed).toBe(first.result.current.dealSeed);
    const revived = renderHook(() =>
      useMatch({ def: whist, seats: HUMANS, snapshot: snap as Parameters<typeof useMatch>[0]['snapshot'] }),
    );
    expect(revived.result.current.dealSeed).toBe(snap.dealSeed);
    const { dealSeed: _drop, ...old } = snap;
    const legacy = renderHook(() =>
      useMatch({ def: whist, seats: HUMANS, snapshot: old as Parameters<typeof useMatch>[0]['snapshot'] }),
    );
    expect(legacy.result.current.dealSeed).toBeNull();
  });
});

describe('the crash screen (E5)', () => {
  function Boom(): never {
    throw new Error('kaboom at trick 7');
  }
  it('shows the build and copies diagnostics with the error', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const writeText = vi.fn(async (_text: string) => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert').textContent).toContain('(test)');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy diagnostics' }));
    });
    const text = String(writeText.mock.calls[0]?.[0]);
    expect(text).toContain('mode: crash');
    expect(text).toContain('error: Error: kaboom at trick 7');
    expect(text).toMatch(/^trystero: .+ \(test\)/);
  });

  it('"Report a problem" opens a new issue with the crash diagnostics filled in (G2)', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );
    const link = screen.getByRole('link', { name: 'Report a problem' }) as HTMLAnchorElement;
    expect(link.target).toBe('_blank');
    fireEvent.click(link);
    const url = new URL(link.href);
    expect(url.pathname).toBe('/jgreid/Trystero/issues/new');
    expect(url.searchParams.get('title')).toBe('Crash: kaboom at trick 7');
    const body = url.searchParams.get('body')!;
    expect(body).toContain('mode: crash');
    expect(body).toContain('error: Error: kaboom at trick 7');
    expect(body).toMatch(/trystero: .+ \(test\)/);
  });
});

describe('the Welcome picker links the tester guide (G1)', () => {
  it('opens docs/TESTING.md on the repository in a new tab', () => {
    render(<WelcomeModal onBegin={() => {}} />);
    const link = screen.getByRole('link', { name: /tester guide/i }) as HTMLAnchorElement;
    expect(link.href).toBe('https://github.com/jgreid/Trystero/blob/main/docs/TESTING.md');
    expect(link.target).toBe('_blank');
    expect(link.rel).toContain('noopener');
  });
});

describe('Play online on the intro stage (E2)', () => {
  it('creates a table for the picked game with the chosen number of friends', async () => {
    const onPlayOnline = vi.fn(async () => {});
    render(<WelcomeModal onBegin={() => {}} onPlayOnline={onPlayOnline} />);
    fireEvent.click(screen.getByRole('button', { name: /hearts/i }));
    // Two equal ways in: the bots, or friends; the friends panel opens on demand.
    await screen.findByRole('dialog', { name: /intro$/ });
    expect(screen.getByRole('button', { name: 'Play the bots' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Play online' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Play with friends' }));
    fireEvent.click(screen.getByRole('button', { name: '2' }));
    expect(screen.getByText(/1 bot fill/)).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'create table' }));
    });
    expect(onPlayOnline).toHaveBeenCalledWith('hearts', 2);
  });

  it('"Play with friends" on the first screen opens the picked game with its friends box showing', async () => {
    const onPlayOnline = vi.fn(async () => {});
    render(<WelcomeModal onBegin={() => {}} onPlayOnline={onPlayOnline} />);
    const friends = screen.getByRole('button', { name: 'Play with friends' });
    fireEvent.click(friends);
    expect(friends.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: /spades/i }));
    await screen.findByRole('dialog', { name: /intro$/ });
    expect(screen.getByRole('region', { name: 'Play online' })).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'create table' }));
    });
    expect(onPlayOnline).toHaveBeenCalledWith('spades', 1);
  });

  it('says why when the lobby refuses, and is absent without a lobby', async () => {
    const onPlayOnline = vi.fn(async () => Promise.reject(new Error('create-match failed (429): slow down')));
    const { unmount } = render(<WelcomeModal onBegin={() => {}} onPlayOnline={onPlayOnline} />);
    fireEvent.click(screen.getAllByRole('button', { name: /spades/i })[0]!);
    await screen.findByRole('dialog', { name: /intro$/ });
    fireEvent.click(screen.getByRole('button', { name: 'Play with friends' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'create table' }));
    });
    expect(screen.getByRole('alert').textContent).toContain('429');
    expect(screen.getByRole('button', { name: 'create table' })).toBeTruthy();
    unmount();
    render(<WelcomeModal onBegin={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Play with friends' })).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: /spades/i })[0]!);
    await screen.findByRole('dialog', { name: /intro$/ });
    expect(screen.queryByRole('button', { name: 'Play with friends' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Begin' })).toBeTruthy();
  });
});

describe('App (E2 / E6)', () => {
  let restoreWs: () => void = () => {};
  beforeEach(() => {
    window.localStorage.clear();
    restoreWs = installMockWebSocket();
  });
  afterEach(() => restoreWs());

  it('applies the theme in remote mode too', async () => {
    saveState({
      version: 1,
      settings: { ...DEFAULT_SETTINGS, mode: 'remote', theme: 'light', remoteUrl: 'wss://w.example/match/whist/r/ws' },
    });
    render(<App />);
    await act(async () => {});
    expect(document.documentElement.classList.contains('theme-light')).toBe(true);
  });

  it('remote mode with no room stays local and opens no socket (it used to read "isn\'t reachable" forever)', async () => {
    // Saved by the Network tab's old Remote button, pressed before any table existed.
    saveState({ version: 1, settings: { ...DEFAULT_SETTINGS, mode: 'remote', remoteUrl: '' } });
    expect(sanitizeSettings({ ...DEFAULT_SETTINGS, mode: 'remote', remoteUrl: '  ' }).mode).toBe('local');
    expect(sanitizeSettings({ ...DEFAULT_SETTINGS, mode: 'remote', remoteUrl: 'wss://w.example/match/whist/r/ws' }).mode).toBe('remote');
    render(<App />);
    await act(async () => {});
    expect(screen.queryByRole('heading', { name: /trystero · remote/i })).toBeNull();
    expect(screen.queryByText(/isn't reachable/)).toBeNull();
    expect(liveInstances()).toHaveLength(0);
  });

  it('"create table" lands in remote mode at the new room, seated', async () => {
    saveState({ version: 1, settings: { ...DEFAULT_SETTINGS, lobbyUrl: 'https://lobby.example' } });
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ matchId: 'n1', url: 'wss://lobby.example/match/spades/n1/ws?bots=2' }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /spades/i }));
    await screen.findByRole('dialog', { name: /intro$/ });
    fireEvent.click(screen.getByRole('button', { name: 'Play with friends' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'create table' }));
    });
    await screen.findByRole('heading', { name: /trystero · remote/i });
    expect(fetchMock).toHaveBeenCalledWith('https://lobby.example/api/lobby/create-match?game=spades&bots=2');
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY)!) as { settings: Record<string, unknown> };
    expect(saved.settings).toMatchObject({
      mode: 'remote',
      gameId: 'spades',
      remoteUrl: 'wss://lobby.example/match/spades/n1/ws?bots=2',
      remoteRole: 'seated',
    });
  });
});
