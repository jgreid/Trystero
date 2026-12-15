// The service worker: solo play with no network (5.0 plan, 4.6 "solid ground").
//
// The build writes dist/sw.js as this file under one generated line,
// `const BUILD = { version, shell, assets }` (vite.config.ts, `offlineWorker`):
// `shell` is the page and what sits beside it (./, the manifest, the icons),
// `assets` is every file under assets/ (content-hashed names), and `version`
// is a hash over both, so any deploy changes this script and the browser
// installs it as a new worker.
//
//   install   fetch the shell into this version's own cache and any asset the
//             shared asset cache does not hold yet (a hashed name never
//             changes, so an update downloads only what changed).
//   waiting   a new version does NOT take over by itself: the page offers
//             "Update" (data/offline.ts) and sends `skip-waiting`. The old
//             page keeps its own shell and assets until then, so a deploy
//             never pulls a chunk out from under an open table.
//   activate  drop older shells and assets this version does not list.
//   fetch     the page and its files from the cache, the network only for
//             what the cache lacks. Web fonts (Google Fonts) are cached as
//             they are used, and the first visit's are fetched again on request. Everything else (the lobby, friends boards,
//             feedback: another origin, or not a GET) is not touched.
//
// Plain JavaScript on purpose: it runs as written, with no bundler step
// between this file and the browser.

const ASSETS = 'trystero-assets';
const SHELL_PREFIX = 'trystero-shell-';
const SHELL = SHELL_PREFIX + BUILD.version;
const FONTS = 'trystero-fonts';
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

const here = (path) => new URL(path, self.registration.scope).href;

async function install() {
  const shell = await caches.open(SHELL);
  // `cache: 'reload'`: the shell is unhashed, so the HTTP cache must not answer for it.
  await shell.addAll(BUILD.shell.map((path) => new Request(here(path), { cache: 'reload' })));
  const assets = await caches.open(ASSETS);
  const held = new Set((await assets.keys()).map((request) => request.url));
  const missing = BUILD.assets.map(here).filter((url) => !held.has(url));
  // A few at a time: a phone on a slow line should not open a hundred connections at once.
  for (let i = 0; i < missing.length; i += 8) await assets.addAll(missing.slice(i, i + 8));
}

async function activate() {
  for (const name of await caches.keys()) {
    if (name.startsWith(SHELL_PREFIX) && name !== SHELL) await caches.delete(name);
  }
  const assets = await caches.open(ASSETS);
  const listed = new Set(BUILD.assets.map(here));
  for (const request of await assets.keys()) {
    if (!listed.has(request.url)) await assets.delete(request);
  }
  await self.clients.claim();
}

async function fromCache(request) {
  const shell = await caches.open(SHELL);
  // Any page of the site is the one page: `?daily`, an invite link, a seed.
  if (request.mode === 'navigate') return (await shell.match(here('./'))) ?? fetch(request);
  // `ignoreVary`: a script asked for with `crossorigin` carries an Origin header the install's own
  // fetch did not, and a server that answers `Vary: Origin` would make the kept copy no match for it.
  const any = { ignoreVary: true };
  return (await shell.match(request, any)) ?? (await (await caches.open(ASSETS)).match(request, any)) ?? fetch(request);
}

async function font(request) {
  const cache = await caches.open(FONTS);
  const held = await cache.match(request);
  if (held) return held;
  const response = await fetch(request);
  // An opaque response (the stylesheet, asked for without CORS) is kept too: status 0, but it renders.
  if (response.ok || response.type === 'opaque') await cache.put(request, response.clone());
  return response;
}

self.addEventListener('install', (event) => event.waitUntil(install()));
self.addEventListener('activate', (event) => event.waitUntil(activate()));
// The fonts of the first visit were fetched before this worker was in the way:
// the page names them (data/offline.ts, `warmFonts`) and they are fetched again
// here (from the HTTP cache, as a rule), with CORS so that a font file can be
// answered to the page's own CORS request later.
async function warmFonts(urls) {
  const cache = await caches.open(FONTS);
  for (const url of urls) {
    try {
      if (!FONT_HOSTS.includes(new URL(url).hostname) || (await cache.match(url))) continue;
      const response = await fetch(url, { mode: 'cors' });
      if (response.ok) await cache.put(url, response);
    } catch {
      /* no network, or not a URL: the font is cached the next time it is used */
    }
  }
}

self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') void self.skipWaiting();
  else if (Array.isArray(event.data?.fonts)) event.waitUntil(warmFonts(event.data.fonts.filter((u) => typeof u === 'string').slice(0, 40)));
});
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin === self.location.origin) {
    if (url.href.startsWith(self.registration.scope)) event.respondWith(fromCache(request));
  } else if (FONT_HOSTS.includes(url.hostname)) {
    event.respondWith(font(request));
  }
});
