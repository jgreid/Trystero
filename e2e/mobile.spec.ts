// Phones (V3_HARDENING_PLAN E1). Runs only in the `mobile` Playwright project
// (iPhone 13 metrics — 390 × 664 CSS px, touch, mobile UA — on Chromium) and
// asserts the layout properties the plan's definition of done names:
//   - no horizontal page scroll on any screen;
//   - the four cards of a trick never overlap (also at 320 px);
//   - the hand fan is on screen without scrolling (it sticks to the bottom);
//   - a fan card is a ≥ 44 px tap target;
//   - the Settings modal fits the screen on every tab;
//   - the trick area and the fan are on screen together (R16);
//   - a phone held sideways gets the phone layout, with the whole trick
//     above the fan (R15).

import { expect, test, type Page } from '@playwright/test';

const ROOM_PORT = Number(process.env['E2E_ROOM_PORT'] ?? 8788);

async function noHorizontalScroll(page: Page, where: string): Promise<void> {
  // Against the device width, not `innerWidth`: a mobile browser that finds
  // content wider than the screen zooms out, widening `innerWidth` with it.
  const device = page.viewportSize()!.width;
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(innerWidth, `${where}: the page zoomed out to ${innerWidth}px`).toBeLessThanOrEqual(device);
  expect(scrollWidth, `${where}: page is ${scrollWidth}px wide on a ${device}px screen`).toBeLessThanOrEqual(device);
}

async function openFresh(page: Page, url = '/'): Promise<void> {
  await page.addInitScript(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });
  await page.goto(url);
}

async function startWhist(page: Page): Promise<void> {
  await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
  await noHorizontalScroll(page, 'welcome modal');
  await page.getByRole('button', { name: /whist/i }).first().click();
  await noHorizontalScroll(page, 'welcome intro');
  await page.getByRole('button', { name: /^begin$/i }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
}

type Box = { x: number; y: number; width: number; height: number };
const overlap = (a: Box, b: Box): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Play our cards until a full trick is on the felt; return the four cards' boxes. */
async function fullTrickBoxes(page: Page): Promise<Box[]> {
  const trickCards = page.getByTestId('trick-card');
  for (let attempt = 0; attempt < 6; attempt++) {
    const legal = page.getByRole('button', { name: /^Play / }).first();
    await expect(legal).toBeVisible({ timeout: 15_000 });
    await legal.click();
    try {
      await expect(trickCards).toHaveCount(4, { timeout: 8_000 });
    } catch {
      continue; // the trick was still open behind us; play again
    }
    const boxes: Box[] = [];
    for (const el of await trickCards.all()) {
      // The card itself, not its "led"/"wins" label.
      const card = el.locator('> div').first();
      const box = await card.boundingBox();
      if (box) boxes.push(box);
    }
    if (boxes.length === 4) return boxes;
  }
  throw new Error('never saw a full trick on the felt');
}

test.describe('phone layout', () => {
  test('local play fits: table, fan in reach, tap targets, four cards apart', async ({ page }) => {
    await openFresh(page);
    await startWhist(page);
    await noHorizontalScroll(page, 'table');

    // The fan is on screen at scroll 0 — sticky along the bottom edge.
    const fan = page.getByRole('group', { name: /Your hand: 13 cards/ });
    await expect(fan).toBeVisible();
    const viewport = page.viewportSize()!;
    const fanBox = (await fan.boundingBox())!;
    expect(fanBox.y + fanBox.height).toBeLessThanOrEqual(viewport.height + 1);
    expect(fanBox.y).toBeGreaterThanOrEqual(0);
    // Thirteen cards in at most two rows.
    const cards = fan.locator(':scope > div');
    await expect(cards).toHaveCount(13);
    const tops = new Set<number>();
    for (const c of await cards.all()) {
      const b = (await c.boundingBox())!;
      tops.add(Math.round(b.y));
      expect(b.width).toBeGreaterThanOrEqual(44);
      expect(b.height).toBeGreaterThanOrEqual(44);
    }
    expect(tops.size).toBeLessThanOrEqual(2);

    const boxes = await fullTrickBoxes(page);
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        expect(overlap(boxes[i]!, boxes[j]!), `trick cards ${i} and ${j} overlap`).toBe(false);
      }
    }
    await noHorizontalScroll(page, 'table mid-trick');
  });

  test('four cards stay apart at 320 px too', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await openFresh(page);
    await startWhist(page);
    await noHorizontalScroll(page, 'table at 320');
    const boxes = await fullTrickBoxes(page);
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        expect(overlap(boxes[i]!, boxes[j]!), `trick cards ${i} and ${j} overlap at 320`).toBe(false);
      }
    }
  });

  test('the Settings modal fits the screen on every tab', async ({ page }) => {
    await openFresh(page);
    await startWhist(page);
    await page.getByRole('button', { name: /settings/i }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Settings' });
    await expect(dialog).toBeVisible();
    const viewport = page.viewportSize()!;
    for (const tab of ['rules', 'game', 'bots', 'visual', 'network']) {
      await dialog.getByRole('button', { name: new RegExp(`^${tab}$`, 'i') }).click();
      const box = (await dialog.boundingBox())!;
      expect(box.x, `${tab}: modal starts off-screen`).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, `${tab}: modal wider than the screen`).toBeLessThanOrEqual(viewport.width);
      await noHorizontalScroll(page, `settings / ${tab}`);
    }
  });

  test('the trick area and the fan are on screen together while a trick is in play', async ({ page }) => {
    // The fan sticks to the bottom; the felt above it must still show the
    // cards being played without a scroll (R16: a header that wraps to three
    // rows on a phone used to push the trick area under the fan).
    await openFresh(page);
    await startWhist(page);
    await page.getByRole('button', { name: /^Play / }).first().click();
    const trick = page.getByTestId('trick-card').first();
    await expect(trick).toBeVisible({ timeout: 15_000 });
    const viewport = page.viewportSize()!;
    const fanBox = (await page.getByRole('group', { name: /Your hand: \d+ cards/ }).boundingBox())!;
    const trickBox = (await trick.boundingBox())!;
    expect(trickBox.y).toBeGreaterThanOrEqual(0);
    expect(trickBox.y + trickBox.height, 'the trick card must sit above the fan').toBeLessThanOrEqual(fanBox.y + 1);
    expect(fanBox.y + fanBox.height).toBeLessThanOrEqual(viewport.height + 1);
  });

  test('a phone held sideways gets the phone layout too (844 × 390)', async ({ page }) => {
    // Wider than the tablet breakpoint, but with no room for the three-column
    // felt and a fan below it: the height query keeps the stacked layout (R15).
    await page.setViewportSize({ width: 844, height: 390 });
    await openFresh(page);
    await startWhist(page);
    await noHorizontalScroll(page, 'landscape table');
    const fan = page.getByRole('group', { name: /Your hand: 13 cards/ });
    await expect(fan).toBeVisible();
    const fanBox = (await fan.boundingBox())!;
    expect(fanBox.y + fanBox.height).toBeLessThanOrEqual(390 + 1);
    // The phone layout, not the desktop felt: the fan is docked, the felt has
    // no 420 px floor, and the side panels flank the trick area so that it
    // fits above the fan in the height that is left.
    const dock = page.locator('.t-fan-dock').first();
    expect(await dock.evaluate((el) => getComputedStyle(el).position)).toBe('sticky');
    const felt = page.locator('.t-felt').first();
    const grid = await felt.evaluate((el) => ({
      minHeight: getComputedStyle(el).minHeight,
      areas: getComputedStyle(el).gridTemplateAreas,
    }));
    expect(grid.minHeight).toBe('0px');
    expect(grid.areas).toMatch(/"north trick east"/);
    // Every card of the trick, not only the led one, is above the fan: play
    // until a trick is complete and check all four.
    const boxes = await fullTrickBoxes(page);
    for (const box of boxes) {
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height, 'a trick card must sit above the fan').toBeLessThanOrEqual(fanBox.y + 1);
    }
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        expect(overlap(boxes[i]!, boxes[j]!), `trick cards ${i} and ${j} overlap sideways`).toBe(false);
      }
    }
  });

  test('remote play fits: an invite link at phone width', async ({ page }) => {
    const id = `pw-m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const ws = `ws://127.0.0.1:${ROOM_PORT}/match/whist/${id}/ws`;
    await openFresh(page, `/#join?${new URLSearchParams({ ws, game: 'whist', from: 'Ada' }).toString()}`);
    // The join card fits too, then takes the seat.
    await expect(page.getByRole('dialog', { name: /join a game of whist/i })).toBeVisible({ timeout: 10_000 });
    await noHorizontalScroll(page, 'join card');
    await page.getByLabel('Your name').fill('Ben');
    await page.getByRole('button', { name: 'join the table' }).click();
    await expect(page.getByLabel(/Your hand: 13 cards/)).toBeVisible({ timeout: 15_000 });
    await noHorizontalScroll(page, 'remote table');
    const fanBox = (await page.getByLabel(/Your hand: 13 cards/).boundingBox())!;
    expect(fanBox.y + fanBox.height).toBeLessThanOrEqual(page.viewportSize()!.height + 1);
  });
});
