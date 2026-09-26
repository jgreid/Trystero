import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { ErrorBoundary } from './components/ErrorBoundary.js';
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

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('#root not found');

createRoot(rootEl).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
