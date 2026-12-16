// The page's side of the service worker (src/ui/data/offline.ts) and the
// update prompt: a first install is not an update and never reloads; a new
// version that installs behind a running page is offered, takes over only
// when the player says so, and the page reloads once when it has; a tab that
// comes back into view checks for a new version at most once an hour; and a
// browser with no service workers is left alone.
//
// The worker itself (src/ui/sw.js) is exercised by e2e/offline.spec.ts, in a
// real browser with the network off.

import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { registerOffline, reloadToLatest, type LatestEnv, type OfflineEnv } from '../../src/ui/data/offline.js';
import { UpdatePrompt } from '../../src/ui/components/UpdatePrompt.js';

function fakeWorker(state = 'installing') {
  const listeners: (() => void)[] = [];
  const worker = {
    state,
    postMessage: vi.fn(),
    addEventListener: (_: 'statechange', l: () => void) => void listeners.push(l),
    become(next: string) {
      worker.state = next;
      listeners.forEach((l) => l());
    },
  };
  return worker;
}

function fakeEnv(opts: { controlled: boolean; waiting?: ReturnType<typeof fakeWorker> }) {
  const found: (() => void)[] = [];
  const changed: (() => void)[] = [];
  const visible: (() => void)[] = [];
  const registration = {
    waiting: opts.waiting ?? null,
    installing: null as ReturnType<typeof fakeWorker> | null,
    update: vi.fn(async () => undefined),
    addEventListener: (_: 'updatefound', l: () => void) => void found.push(l),
  };
  const container = {
    controller: opts.controlled ? {} : (null as unknown),
    register: vi.fn(async () => registration),
    addEventListener: (_: 'controllerchange', l: () => void) => void changed.push(l),
  };
  let now = 0;
  const env: OfflineEnv = { container, reload: vi.fn(), onVisible: (l) => void visible.push(l), now: () => now };
  return {
    env,
    registration,
    container,
    /** A new worker starts installing behind the page. */
    install() {
      const worker = fakeWorker();
      registration.installing = worker;
      found.forEach((l) => l());
      return worker;
    },
    takeOver() {
      container.controller = {};
      changed.forEach((l) => l());
    },
    comeBack(afterMs: number) {
      now += afterMs;
      visible.forEach((l) => l());
    },
  };
}

describe('registering the service worker', () => {
  it('a first visit installs without an offer and without a reload', async () => {
    const f = fakeEnv({ controlled: false });
    const onUpdate = vi.fn();
    expect(await registerOffline('./sw.js', onUpdate, f.env)).toBe(true);
    expect(f.container.register).toHaveBeenCalledWith('./sw.js');
    const first = f.install();
    first.become('installed');
    first.become('activated');
    f.takeOver(); // clients.claim()
    expect(onUpdate).not.toHaveBeenCalled();
    expect(f.env.reload).not.toHaveBeenCalled();
  });

  it('a new version behind a running page is offered, waits to be taken, and reloads the page once', async () => {
    const f = fakeEnv({ controlled: true });
    const onUpdate = vi.fn<(apply: () => void) => void>();
    await registerOffline('./sw.js', onUpdate, f.env);
    const next = f.install();
    expect(onUpdate).not.toHaveBeenCalled();
    next.become('installed');
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(next.postMessage).not.toHaveBeenCalled();
    expect(f.env.reload).not.toHaveBeenCalled();
    onUpdate.mock.calls[0]![0]();
    expect(next.postMessage).toHaveBeenCalledWith('skip-waiting');
    f.takeOver();
    f.takeOver();
    expect(f.env.reload).toHaveBeenCalledTimes(1);
  });

  it('a version already waiting when the page opens is offered at once; one accepted in another tab reloads this one', async () => {
    const waiting = fakeWorker('installed');
    const f = fakeEnv({ controlled: true, waiting });
    const onUpdate = vi.fn();
    await registerOffline('./sw.js', onUpdate, f.env);
    expect(onUpdate).toHaveBeenCalledTimes(1);
    f.takeOver(); // the other tab said yes
    expect(f.env.reload).toHaveBeenCalledTimes(1);
  });

  it('a tab that comes back into view asks for a new version at most once an hour', async () => {
    const f = fakeEnv({ controlled: true });
    await registerOffline('./sw.js', () => {}, f.env);
    f.comeBack(10 * 60 * 1000);
    expect(f.registration.update).not.toHaveBeenCalled();
    f.comeBack(51 * 60 * 1000);
    expect(f.registration.update).toHaveBeenCalledTimes(1);
    f.comeBack(5 * 60 * 1000);
    expect(f.registration.update).toHaveBeenCalledTimes(1);
  });

  it('does nothing where there are no service workers, or the browser refuses one', async () => {
    const none: OfflineEnv = { container: null, reload: vi.fn(), onVisible: vi.fn(), now: () => 0 };
    expect(await registerOffline('./sw.js', () => {}, none)).toBe(false);
    const f = fakeEnv({ controlled: false });
    f.container.register.mockRejectedValueOnce(new Error('insecure'));
    expect(await registerOffline('./sw.js', () => {}, f.env)).toBe(false);
    // A browser that blocks workers by policy resolves with nothing (the browser tests run so).
    const blocked = fakeEnv({ controlled: false });
    blocked.container.register.mockResolvedValueOnce(undefined as never);
    expect(await registerOffline('./sw.js', () => {}, blocked.env)).toBe(false);
  });
});

describe('reloading into the newest version (the server said this page is out of date)', () => {
  it('fetches the new worker, lets it take over, then reloads', async () => {
    const next = fakeWorker('installing');
    const changed: (() => void)[] = [];
    const order: string[] = [];
    next.postMessage.mockImplementation(() => {
      order.push('skip-waiting');
      changed.forEach((l) => l());
    });
    const registration = { waiting: null, installing: null as typeof next | null, update: vi.fn(async () => void (registration.installing = next)) };
    const env: LatestEnv = {
      container: { getRegistration: async () => registration, addEventListener: (_t, l) => void changed.push(l) },
      reload: () => void order.push('reload'),
      wait: () => new Promise(() => {}),
    };
    const done = reloadToLatest(env);
    await vi.waitFor(() => expect(registration.update).toHaveBeenCalled());
    expect(order).toEqual([]);
    next.become('installed');
    await done;
    expect(order).toEqual(['skip-waiting', 'reload']);
  });

  it('is a plain reload with no worker, with nothing new, and when the check fails', async () => {
    const reload = vi.fn();
    const wait = () => Promise.resolve();
    await reloadToLatest({ container: null, reload, wait });
    await reloadToLatest({ container: { getRegistration: async () => ({ waiting: null, installing: null, update: async () => undefined }), addEventListener: () => {} }, reload, wait });
    await reloadToLatest({ container: { getRegistration: async () => ({ waiting: null, installing: null, update: () => Promise.reject(new Error('offline')) }), addEventListener: () => {} }, reload, wait });
    expect(reload).toHaveBeenCalledTimes(3);
  });
});

describe('the update prompt', () => {
  it('says the match is kept, updates when asked, and goes away on Later', () => {
    const onUpdate = vi.fn();
    const { unmount } = render(<UpdatePrompt onUpdate={onUpdate} />);
    expect(screen.getByRole('status').textContent).toContain('Your match is kept');
    fireEvent.click(screen.getByRole('button', { name: 'Update' }));
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Updating…' }).hasAttribute('disabled')).toBe(true);
    unmount();
    render(<UpdatePrompt onUpdate={onUpdate} />);
    fireEvent.click(screen.getByRole('button', { name: 'Later' }));
    expect(screen.queryByRole('status')).toBeNull();
    expect(onUpdate).toHaveBeenCalledTimes(1);
  });
});
