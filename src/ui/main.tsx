// The browser entry: applies the saved theme before first paint, then mounts
// <StrictMode><ErrorBoundary><App/>.

import { StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { App } from './App.js';
import { ErrorBoundary } from './components/ErrorBoundary.js';
import { registerOffline, warmFonts } from './data/offline.js';
import { applyComfort, loadState } from './data/persistence.js';
import './styles/theme.css';

// After a redeploy, an open tab's lazy chunks (Settings, remote play, …) are
// gone from the server, and `import()` rejects into the error screen, where
// "Try again" re-imports the same missing file (K11). Vite reports it as
// `vite:preloadError`; reload once to pick up the new build. A marker in
// sessionStorage keeps a genuinely broken deploy from reload-looping: a
// second failure within a minute is left to the error screen.
window.addEventListener('vite:preloadError', (event) => {
  const KEY = 'trystero:chunk-reload';
  let last = 0;
  try {
    last = Number(window.sessionStorage.getItem(KEY) ?? 0);
  } catch {
    /* storage blocked: still reload once per page */
  }
  if (Date.now() - last < 60_000) return;
  try {
    window.sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    /* ignore */
  }
  event.preventDefault();
  window.location.reload();
});

// A break nobody caught (an error in a handler or a timer, a promise rejected
// with no one listening) is reported, anonymously, where the build has
// somewhere to report to and the player has not turned it off. The reporter
// loads on the first break (data/errorReports.ts says what is sent).
const reportBreak = (kind: 'error' | 'rejection', thrown: unknown): void =>
  void import('./data/errorReports.js').then((m) => m.reportError(kind, thrown)).catch(() => undefined);
window.addEventListener('error', (event) => reportBreak('error', (event.error as unknown) ?? event.message));
window.addEventListener('unhandledrejection', (event) => reportBreak('rejection', event.reason as unknown));

// The theme and reduced-motion classes go on <html> before the first render.
// App's effects keep them in sync afterwards, but an effect runs after the
// first paint: a light-theme player saw the night palette first, and every
// `transition-colors` element then faded to the light palette over ~150 ms
// (which also let axe catch mid-fade colours in e2e/a11y.spec.ts).
const saved = loadState()?.settings;
if (saved?.theme === 'light') document.documentElement.classList.add('theme-light');
if (saved?.reducedMotion) document.documentElement.classList.add('reduce-motion');
if (saved?.look) document.documentElement.dataset.look = saved.look;
applyComfort(document.documentElement, saved, typeof window.matchMedia === 'function' && window.matchMedia('(prefers-contrast: more)').matches);

// Ask the browser to keep what the player has earned (data/backup.ts): silent
// where the browser decides by itself, left to Settings → Save in Firefox.
// Off the first-paint path.
void import('./data/backup.js').then((m) => m.askToKeepQuietly()).catch(() => undefined);

// Solo play with no network: the service worker (sw.js, written by the build)
// keeps the page and its files. Production builds only; a dev server has no
// file list to keep. A new version waits until the player takes the update.
if (import.meta.env.PROD) {
  let prompt: Root | null = null;
  window.addEventListener('load', () => {
    void registerOffline('./sw.js', (apply) => {
      void import('./components/UpdatePrompt.js').then(({ UpdatePrompt }) => {
        prompt ??= createRoot(document.body.appendChild(document.createElement('div')));
        prompt.render(<UpdatePrompt onUpdate={apply} />);
      });
    }).then((registered) => registered && warmFonts());
  });
}

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('#root not found');

const start = () =>
  createRoot(rootEl).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>,
  );
// A saved table look: its stylesheet (a lazy chunk) is in place before the
// first render. Loaded after it, the page was drawn as the standing table and
// then changed palette, type size and seat sizes in front of the player, the
// seats easing to their new size over 300 ms (which also moved a bid button
// under a pointer in e2e/smoke.spec.ts when the timing fell that way).
// The standing table has a sheet of its own too (parlor.css), for the same reason.
void (saved?.look ? import('./styles/looks.css') : import('./styles/parlor.css')).then(start, start);
