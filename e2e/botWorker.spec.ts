// Bot compute off the main thread (V3_HARDENING_PLAN E9): four Strategists
// play Hearts on a CPU slowed to a phone's, while a 10 ms heartbeat on the
// main thread records every stall. The Strategist's IS-MCTS has no time
// budget: 20–60 ms a move on a desktop, 200–350 ms at this speed, and
// in-thread each of those was a stall (~2.5 s over three tricks when this
// test was written). With the search in bot.worker.ts only rendering is left
// (~0.3 s). The Long Tasks API is no use here: Chromium reports the worker's
// tasks to the page's observer too.

import { expect, test } from '@playwright/test';

test('four Strategists play without blocking the main thread', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'desktop Chromium only: CPU throttling is a DevTools feature');
  await page.addInitScript(() => {
    window.localStorage.setItem(
      'trystero:v1',
      JSON.stringify({
        version: 1,
        settings: { gameId: 'hearts', seats: ['strategist', 'strategist', 'strategist', 'strategist'], botSpeed: 'fast' },
      }),
    );
    // A 10 ms heartbeat on the main thread: each gap past its period is
    // time the thread could not answer input.
    const w = window as unknown as { __stalls: number[] };
    w.__stalls = [];
    let last = performance.now();
    setInterval(() => {
      const now = performance.now();
      if (now - last > 50) w.__stalls.push(now - last);
      last = now;
    }, 10);
  });
  await page.goto('/?seed=5');
  await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
  await page.keyboard.press('Escape'); // the splash; the bots are already playing

  // Card play has begun (after the pass): from here, slow the CPU to a
  // phone's and count only what runs on the main thread from now on.
  const tricks = page.locator('.t-trick-counter').first();
  await expect(tricks).toHaveText(/trick 2 \/ 13/i, { timeout: 30_000 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  await page.evaluate(() => {
    (window as unknown as { __stalls: number[] }).__stalls = [];
  });
  await expect(tricks).toHaveText(/trick 4 \/ 13/i, { timeout: 60_000 }); // eight searches at least
  const stalls = await page.evaluate(() => (window as unknown as { __stalls: number[] }).__stalls);
  const total = stalls.reduce((a, b) => a + b, 0);
  expect(total, `main-thread stalls (ms): ${stalls.map((d) => Math.round(d)).join(', ')}`).toBeLessThan(1_200);

  // And a tap mid-play lands at once: Settings opens promptly.
  const t0 = Date.now();
  await page.getByRole('button', { name: /settings/i }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(Date.now() - t0).toBeLessThan(1_500);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
});
