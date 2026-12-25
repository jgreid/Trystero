// Dialogs fitted to the window (hooks/useFit.ts), from the review of 2026-12-21 ("make sure they fit on a
// single screen correctly on each device; the Under the Rose summary has been too big"):
//   - the hand summary of the tallest case found (Under the Rose at six: six lines, a call a line, the
//     chart, six hands) is one screen on a 1280 × 800 laptop, its way on in view, and on a phone held
//     sideways the score and the hands share the screen;
//   - a game's intro keeps its way in on the screen on a laptop and an upright tablet (Skat's ran 56 px
//     and 294 px under);
//   - Settings' Bots tab does not scroll at 1280 × 800;
//   - on an upright tablet the fourteen bids of Spades stand inside their frame (0 and 13 were cut off).
// The summary is reached with a bot in every chair, so no game's play has to be scripted here.

import { expect, test, type Page } from '@playwright/test';
import { openBackRoom } from './backRoom.js';

const SETTINGS = {
  seats: ['human', 'forecaster', 'forecaster', 'forecaster'],
  botSpeed: 'fast',
  theme: 'night',
  reducedMotion: true,
  showAllHands: false,
  showBotReasoning: false,
  showBotSpeech: false,
  paused: false,
  mode: 'local',
  remoteUrl: '',
  lobbyUrl: '',
  remoteRole: 'seated',
  remoteName: '',
  bots: 3,
};

async function open(page: Page, settings: Record<string, unknown>, size: { width: number; height: number }): Promise<void> {
  await page.setViewportSize(size);
  await page.addInitScript((state) => {
    if (window.localStorage.getItem('trystero:v1') === null) window.localStorage.setItem('trystero:v1', state);
  }, JSON.stringify({ version: 1, settings: { ...SETTINGS, ...settings } }));
  await page.goto('/');
  await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
}

/** 'fits', or the boxes that say why not: a browser this was not written in is read from the failure's message. */
const fits = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const dialog = [...document.querySelectorAll('[role=dialog]')].at(-1) as HTMLElement;
    const outer = dialog.parentElement!;
    // The overlay counts only where it is the box that scrolls (an intro's, Settings'): the summary scrolls in
    // itself, and its overlay's padding is not something a dialog a few pixels inside the window runs over.
    const rect = dialog.getBoundingClientRect();
    const scrolls = /auto|scroll/.test(getComputedStyle(outer).overflowY);
    const run = Math.max(dialog.scrollHeight - dialog.clientHeight, scrolls ? outer.scrollHeight - outer.clientHeight : 0, Math.ceil(rect.bottom - innerHeight), Math.ceil(-rect.top));
    if (run <= 1) return 'fits';
    const zoomed = [...dialog.querySelectorAll<HTMLElement>('div')].find((d) => d.style.zoom !== '');
    const inner = (zoomed ?? [...dialog.children].filter((c) => c.tagName === 'DIV').sort((a, b) => b.scrollHeight - a.scrollHeight)[0] ?? dialog.firstElementChild) as HTMLElement;
    // What setting it smaller by hand does here, so a browser's own reading of `zoom` shows in the message.
    const was = inner.style.zoom;
    inner.style.zoom = '0.8';
    const tried = { reads: inner.style.zoom, computed: getComputedStyle(inner).zoom, supports: CSS.supports('zoom', '0.8'), dialog: [dialog.scrollHeight, dialog.clientHeight], outer: [outer.scrollHeight, outer.clientHeight], inner: Math.round(inner.getBoundingClientRect().height) };
    inner.style.zoom = was;
    return JSON.stringify({
      over: run,
      fit: dialog.dataset['fit'] ?? outer.dataset['fit'],
      zoom: zoomed?.style.zoom ?? 'none',
      dialog: [dialog.scrollHeight, dialog.clientHeight, Math.round(dialog.getBoundingClientRect().height)],
      outer: [outer.scrollHeight, outer.clientHeight],
      inner: [Math.round(inner.getBoundingClientRect().height), inner.offsetHeight, inner.scrollHeight],
      overflowY: [getComputedStyle(dialog).overflowY, getComputedStyle(outer).overflowY],
      window: [innerWidth, innerHeight],
      tried,
      agent: navigator.userAgent.split(' ').slice(-2).join(' '),
    });
  });

test('Under the Rose at six: the hand summary is one screen on a laptop, and on a phone held sideways', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page, { gameId: 'underTheRose', seats: ['forecaster', 'forecaster', 'forecaster', 'forecaster'], tableSize: { underTheRose: 6 }, density: { underTheRose: 'play' } }, { width: 1280, height: 800 });
  await page.getByRole('button', { name: /^The back room/ }).click();
  await page.getByRole('button', { name: /under the rose/i }).first().click();
  await page.getByRole('button', { name: /^begin$/i }).click();
  const summary = page.getByRole('dialog', { name: 'Hand complete' });
  await expect(summary).toBeVisible({ timeout: 90_000 });
  await expect(summary.locator('.t-tally-name')).toHaveCount(6);
  await expect.poll(() => fits(page), { message: 'the summary does not scroll at 1280 × 800' }).toBe('fits');
  const next = summary.getByRole('button', { name: /^next hand$/i });
  const chart = summary.locator('.t-sum-pic');
  for (const [what, part] of [['the way on', next], ['the trick chart', chart]] as const) {
    const box = (await part.boundingBox())!;
    expect(box.y, `${what} is on the screen`).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height, `${what} is on the screen`).toBeLessThanOrEqual(800);
  }
  // Never set smaller than four fifths.
  const zoom = await summary.evaluate((el) => Number((el.firstElementChild as HTMLElement).style.zoom || 1));
  expect(zoom).toBeGreaterThanOrEqual(0.8);
  // Sideways on a phone: the score beside the six hands, the way on in view.
  await page.setViewportSize({ width: 932, height: 430 });
  // The deal is not seeded, and each call is a line under the score: up to three (most hands) the summary is
  // one screen; a hand of four to six calls scrolls them under the way on, which stays in view either way.
  const calls = await summary.getByText(/^Trick \d+: .* called /).count();
  if (calls <= 3) await expect.poll(() => fits(page), { message: 'the summary does not scroll at 932 × 430' }).toBe('fits');
  await expect.poll(async () => { const b = (await next.boundingBox())!; return b.y + b.height; }, { message: 'the way on is in view at 932 × 430' }).toBeLessThanOrEqual(430);
  const sheet = (await summary.locator('.t-tally').boundingBox())!;
  const hands = (await summary.getByRole('group', { name: /hands as dealt/ }).boundingBox())!;
  expect(hands.x, 'the hands stand beside the score').toBeGreaterThanOrEqual(sheet.x + sheet.width - 1);
  expect(hands.y + hands.height, 'the hands are on the screen').toBeLessThanOrEqual(430);
});

for (const size of [{ width: 1280, height: 800 }, { width: 768, height: 1024 }]) {
  test(`a game's intro keeps its way in on the screen (${size.width} × ${size.height})`, async ({ page }) => {
    await open(page, { gameId: 'whist' }, size);
    for (const game of [/^skat/i, /under the rose/i, /pinochle/i]) {
      const back = page.getByRole('button', { name: /^The back room/ });
      if ((await back.getAttribute('aria-expanded')) !== 'true') await back.click();
      await page.getByRole('dialog').getByRole('button', { name: game }).first().click();
      const begin = page.getByRole('button', { name: /^begin$/i });
      await expect
        .poll(async () => { const b = (await begin.boundingBox())!; return b.y + b.height; }, { message: `${String(game)}: Begin is on the screen` })
        .toBeLessThanOrEqual(size.height);
      expect(await fits(page), `${String(game)}: the intro does not scroll`).toBe('fits');
      await page.getByRole('button', { name: /back/i }).first().click();
    }
  });
}

test('Settings at 1280 × 800: the Bots tab does not scroll', async ({ page }) => {
  await open(page, { gameId: 'whist', density: { whist: 'play' } }, { width: 1280, height: 800 });
  await openBackRoom(page);
  await page.getByRole('button', { name: /whist/i }).first().click();
  await page.getByRole('button', { name: /^begin$/i }).click();
  await page.getByRole('button', { name: /settings/i }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  for (const tab of ['game', 'bots', 'visual', 'save']) {
    await dialog.getByRole('button', { name: new RegExp(`^${tab}$`, 'i') }).click();
    await expect.poll(() => fits(page), { message: `${tab}: the dialog does not scroll` }).toBe('fits');
  }
});

test('Spades on an upright tablet (768 × 1024): every bid stands inside its frame', async ({ page }) => {
  await open(page, { gameId: 'spades', density: { spades: 'play' } }, { width: 768, height: 1024 });
  await page.getByRole('button', { name: /spades/i }).first().click();
  await page.getByRole('button', { name: /^begin$/i }).click();
  const bids = page.getByRole('button', { name: /^Bid \d+$/ });
  await expect(bids).toHaveCount(14, { timeout: 30_000 });
  const frame = (await page.locator('.t-bid-grid').locator('..').boundingBox())!;
  for (const bid of [bids.first(), bids.last()]) {
    const box = (await bid.boundingBox())!;
    expect(box.x, 'a bid is inside the frame').toBeGreaterThanOrEqual(frame.x);
    expect(box.x + box.width, 'a bid is inside the frame').toBeLessThanOrEqual(frame.x + frame.width + 1);
    expect(box.x + box.width, 'a bid is on the screen').toBeLessThanOrEqual(768);
    expect(box.width, 'a bid is a target of 44 px or more').toBeGreaterThanOrEqual(44);
  }
});
