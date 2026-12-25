// Solo play with no network (src/ui/sw.js, data/offline.ts): after one visit
// the service worker holds the page and every file of the bundle, so with the
// network gone a reload opens the site, a game starts, cards can be played,
// and a dialog whose chunk was never fetched while online still opens.
//
// "Gone" is real here: the test serves the bundle from a server of its own
// and stops it. Playwright's offline switch is an emulation, and WebKit's
// fails a reload outright ("WebKit encountered an internal error") before the
// service worker is asked; a stopped server is the same in every engine.
//
// Every other spec blocks service workers (playwright.config.ts); this one
// lets its own in.

import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo, Socket } from 'node:net';
import { extname, join, normalize, resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { openBackRoom } from './backRoom.js';

test.use({ serviceWorkers: 'allow' });

const DIST = resolve(process.cwd(), 'dist');
const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.wasm': 'application/wasm',
};

/** The built site on a port of its own, and a way to take it off the network for good. */
async function serveDist(): Promise<{ url: string; stop: () => Promise<void> }> {
  const sockets = new Set<Socket>();
  const server: Server = createServer((req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname));
    let file = join(DIST, path);
    if (!file.startsWith(DIST)) {
      res.writeHead(403).end();
      return;
    }
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!existsSync(file)) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
    createReadStream(file).pipe(res);
  });
  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}/`,
    stop: () =>
      new Promise<void>((done) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => done());
      }),
  };
}

test('after one visit the site opens and plays with the network off', async ({ page }) => {
  const site = await serveDist();
  await page.goto(site.url);
  await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
  // Installed (every file fetched), active, and in charge of this page.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>((resolve) => navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true }));
    }
  });
  const kept = await page.evaluate(async () => (await (await caches.open('trystero-assets')).keys()).length);
  expect(kept).toBeGreaterThan(50);

  await site.stop();
  // Nothing answers at that address now: what opens is what the worker kept.
  expect(await page.request.get(site.url).then(() => 'answered', () => 'gone')).toBe('gone');
  await page.reload();

  await openBackRoom(page);
  await page.getByRole('button', { name: /whist/i }).first().click();
  await page.getByRole('button', { name: /^begin$/i }).click();
  const hand = page.getByLabel(/Your hand: \d+ cards?/);
  await expect(hand).toBeVisible({ timeout: 10_000 });
  // The bots play (their worker and its chunks come from the cache) until it is your turn, and your card goes down.
  const card = hand.getByRole('button').and(page.locator(':not([disabled]):not([aria-disabled="true"])')).first();
  await expect(card).toBeVisible({ timeout: 15_000 });
  await card.click();
  await expect(page.getByLabel(/Your hand: 12 cards/)).toBeVisible({ timeout: 10_000 });

  // A lazy chunk this visit never fetched: Settings, and its Save tab.
  await page.getByRole('button', { name: /settings/i }).first().click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.getByRole('button', { name: 'save', exact: true }).click();
  await expect(settings.getByRole('button', { name: 'Save a file' })).toBeVisible();
});
