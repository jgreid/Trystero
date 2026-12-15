// The browser entry: applies the saved theme before first paint, then mounts
// <StrictMode><ErrorBoundary><App/>.

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { ErrorBoundary } from './components/ErrorBoundary.js';
import { loadState } from './data/persistence.js';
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

// The theme and reduced-motion classes go on <html> before the first render.
// App's effects keep them in sync afterwards, but an effect runs after the
// first paint: a light-theme player saw the night palette first, and every
// `transition-colors` element then faded to the light palette over ~150 ms
// (which also let axe catch mid-fade colours in e2e/a11y.spec.ts).
const saved = loadState()?.settings;
if (saved?.theme === 'light') document.documentElement.classList.add('theme-light');
if (saved?.reducedMotion) document.documentElement.classList.add('reduce-motion');
if (saved?.look) document.documentElement.dataset.look = saved.look;

// Ask the browser to keep what the player has earned (data/backup.ts): silent
// where the browser decides by itself, left to Settings → Progress in Firefox.
// Off the first-paint path: the main chunk has no room to spare.
void import('./data/backup.js').then((m) => m.askToKeepQuietly()).catch(() => undefined);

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
