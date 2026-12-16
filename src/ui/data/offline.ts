// The page's side of the service worker (src/ui/sw.js): register it, and
// when a new version has installed and is waiting, offer the update.
//
// A new version never takes over a page by itself. `onUpdate` is called with
// an `apply` function; the page shows "Update" (components/UpdatePrompt),
// `apply` tells the waiting worker to take over, and the page reloads when
// it has (`controllerchange`). A match in progress is in localStorage and
// resumes. A first visit has no controller yet: the worker claims the page
// with nothing to update, so that change is not a reason to reload.
//
// Tabs stay open for days, so the registration is checked for a new version
// when the tab comes back into view, at most once an hour.

const CHECK_EVERY_MS = 60 * 60 * 1000;

interface WorkerLike {
  readonly state: string;
  postMessage(message: unknown): void;
  addEventListener(type: 'statechange', listener: () => void): void;
}

interface RegistrationLike {
  readonly waiting: WorkerLike | null;
  readonly installing: WorkerLike | null;
  update(): Promise<unknown>;
  addEventListener(type: 'updatefound', listener: () => void): void;
}

export interface OfflineEnv {
  readonly container: {
    readonly controller: unknown;
    register(url: string): Promise<RegistrationLike>;
    addEventListener(type: 'controllerchange', listener: () => void): void;
  } | null;
  readonly reload: () => void;
  readonly onVisible: (listener: () => void) => void;
  readonly now: () => number;
}

function browserEnv(): OfflineEnv {
  const container = typeof navigator !== 'undefined' && 'serviceWorker' in navigator ? navigator.serviceWorker : null;
  return {
    container: container as OfflineEnv['container'],
    reload: () => window.location.reload(),
    onVisible: (listener) =>
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') listener();
      }),
    now: () => Date.now(),
  };
}

/**
 * Register the service worker at `url`. `onUpdate(apply)` is called each
 * time a new version is waiting. Resolves false where there is nothing to
 * register with (an old browser, a private mode that refuses, plain http).
 */
export async function registerOffline(
  url: string,
  onUpdate: (apply: () => void) => void,
  env: OfflineEnv = browserEnv(),
): Promise<boolean> {
  const { container } = env;
  if (container === null) return false;
  // Whether a worker ran this page from the start: only then is a change of worker an update.
  const controlled = container.controller !== null && container.controller !== undefined;
  let registration: RegistrationLike | undefined;
  try {
    registration = await container.register(url);
  } catch {
    return false;
  }
  // A browser that blocks workers by policy can resolve with nothing at all.
  if (!registration) return false;
  const reg = registration;

  let applying = false;
  const offer = (worker: WorkerLike): void =>
    onUpdate(() => {
      applying = true;
      worker.postMessage('skip-waiting');
    });
  // With no controller the waiting worker is this page's first: it activates by itself.
  const isUpdate = (): boolean => controlled || (container.controller !== null && container.controller !== undefined);

  if (reg.waiting && isUpdate()) offer(reg.waiting);
  reg.addEventListener('updatefound', () => {
    const worker = reg.installing;
    if (!worker) return;
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed' && isUpdate()) offer(worker);
    });
  });

  let reloaded = false;
  container.addEventListener('controllerchange', () => {
    // Reload for an update the player asked for here, or one accepted in another tab of a page a worker already ran.
    if (reloaded || !(applying || controlled)) return;
    reloaded = true;
    env.reload();
  });

  let checked = env.now();
  env.onVisible(() => {
    if (env.now() - checked < CHECK_EVERY_MS) return;
    checked = env.now();
    void reg.update().catch(() => undefined);
  });
  return true;
}

const FONT_HOST = /^https:\/\/fonts\.(googleapis|gstatic)\.com\//;

/**
 * Tell the worker which web fonts this page has loaded, so it can keep them:
 * on a first visit they were fetched before there was a worker to see them.
 */
export function warmFonts(): void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  void navigator.serviceWorker.ready
    .then((registration) => {
      const fonts = performance
        .getEntriesByType('resource')
        .map((entry) => entry.name)
        .filter((name) => FONT_HOST.test(name));
      if (fonts.length > 0) registration.active?.postMessage({ fonts });
    })
    .catch(() => undefined);
}

interface UpdatableRegistration {
  readonly waiting: WorkerLike | null;
  readonly installing: WorkerLike | null;
  update(): Promise<unknown>;
}

export interface LatestEnv {
  readonly container: {
    getRegistration(): Promise<UpdatableRegistration | undefined>;
    addEventListener(type: 'controllerchange', listener: () => void): void;
  } | null;
  readonly reload: () => void;
  /** Resolve after `ms` (a new version that never finishes installing must not hold the page). */
  readonly wait: (ms: number) => Promise<void>;
}

/**
 * Reload into the newest version. A plain reload under a service worker is
 * the same page again: the worker answers with the shell it holds. So when
 * the server has told this page it is out of date (a wire version it no
 * longer speaks), ask for the new worker, let it take over, and then reload.
 * With no worker, or no network, this is a plain reload.
 */
export async function reloadToLatest(env?: LatestEnv): Promise<void> {
  const e: LatestEnv = env ?? {
    container: typeof navigator !== 'undefined' && 'serviceWorker' in navigator ? navigator.serviceWorker : null,
    reload: () => window.location.reload(),
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  };
  try {
    const registration = await e.container?.getRegistration();
    if (registration) {
      await registration.update();
      const next = registration.waiting ?? registration.installing;
      if (next) {
        const installed = new Promise<void>((resolve) => {
          if (next.state !== 'installing') return resolve();
          next.addEventListener('statechange', () => next.state !== 'installing' && resolve());
        });
        await Promise.race([installed, e.wait(20_000)]);
        const taken = new Promise<void>((resolve) => e.container?.addEventListener('controllerchange', () => resolve()));
        next.postMessage('skip-waiting');
        await Promise.race([taken, e.wait(3_000)]);
      }
    }
  } catch {
    /* no network, or no worker to ask: reload what there is */
  }
  e.reload();
}
