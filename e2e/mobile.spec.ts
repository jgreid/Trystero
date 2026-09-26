// Phones (V3_HARDENING_PLAN E1). Runs only in the `mobile` Playwright project
// (iPhone 13 metrics — 390 × 664 CSS px, touch, mobile UA — on Chromium) and
// asserts the layout properties the plan's definition of done names:
//   - no horizontal page scroll on any screen;
//   - the four cards of a trick never overlap (also at 320 px);
//   - the hand fan is on screen without scrolling (it sticks to the bottom);
//   - a fan card is a ≥ 44 px tap target;
//   - the Settings modal fits the screen on every tab.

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

  test('remote play fits: an invite link at phone width', async ({ page }) => {
    const id = `pw-m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const ws = `ws://127.0.0.1:${ROOM_PORT}/match/whist/${id}/ws`;
    await openFresh(page, `/#join?${new URLSearchParams({ ws, game: 'whist' }).toString()}`);
    await expect(page.getByLabel(/Your hand: 13 cards/)).toBeVisible({ timeout: 15_000 });
    await noHorizontalScroll(page, 'remote table');
    const fanBox = (await page.getByLabel(/Your hand: 13 cards/).boundingBox())!;
    expect(fanBox.y + fanBox.height).toBeLessThanOrEqual(page.viewportSize()!.height + 1);
  });
});
