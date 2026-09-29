// Bot compute off the main thread (V3_HARDENING_PLAN E9): four Strategists
// play Hearts on a CPU slowed to a phone's, while a 10 ms heartbeat on the
// main thread records every stall. The Strategist's IS-MCTS has no time
// budget: 20–60 ms a move on a desktop, 200–350 ms at this speed, and
// in-thread each of those was a stall (~2.5 s over three tricks when this
// test was written). With the search in bot.worker.ts only rendering is left
// (~0.3 s). The Long Tasks API is no use here: Chromium reports the worker's
// tasks to the page's observer too.
//
// Both measurements are taken on the page, never with the test runner's
// clock (V3_RELEASE_READINESS R24). The first version timed a click with
// `Date.now()` around Playwright's `click()` + `toBeVisible()`, which spans
// CDP round trips and the assertion's polling steps (up to 1 s apart) on top
// of anything the page did; a shared runner pushed that past its budget with
// the page itself idle.

import { expect, test, type Page } from '@playwright/test';

interface Probe {
  /** Heartbeat gaps over 50 ms, in ms, since the last reset. */
  __stalls: number[];
  /** Tap → dialog latencies, in ms, one per Settings open. */
  __taps: number[];
}

/**
 * Open Settings from the header and return the tap → dialog latency the page
 * measured: from the pointerdown's own timestamp (stamped when the browser
 * received the input, before the renderer's main thread got to it) to the
 * first frame after the dialog is in the DOM. Then close it again.
 */
async function openSettingsAndMeasure(page: Page): Promise<number> {
  const before = await page.evaluate(() => (window as unknown as Probe).__taps.length);
  await page.getByRole('button', { name: /settings/i }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect
    .poll(() => page.evaluate((n) => (window as unknown as Probe).__taps.length > n, before))
    .toBe(true);
  const latency = await page.evaluate((n) => (window as unknown as Probe).__taps[n], before);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  return latency ?? Number.NaN;
}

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
    const w = window as unknown as Probe;
    // A 10 ms heartbeat on the main thread: each gap past its period is
    // time the thread could not answer input.
    w.__stalls = [];
    let last = performance.now();
    setInterval(() => {
      const now = performance.now();
      if (now - last > 50) w.__stalls.push(now - last);
      last = now;
    }, 10);
    // Tap latency: a pointerdown arms the probe; the first frame after a
    // dialog appears in the DOM records pointerdown → frame. `timeStamp` and
    // `performance.now()` share a clock, so a tap the main thread could not
    // service at once shows up as a longer latency.
    w.__taps = [];
    let pending: number | null = null;
    document.addEventListener('pointerdown', (e) => {
      pending = e.timeStamp;
    }, true);
    new MutationObserver(() => {
      if (pending === null || document.querySelector('[role="dialog"]') === null) return;
      const start = pending;
      pending = null;
      requestAnimationFrame(() => w.__taps.push(performance.now() - start));
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto('/?seed=5');
  await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
  await page.keyboard.press('Escape'); // the splash; the bots are already playing

  // The unthrottled reference for the tap check: the first open also loads
  // the Settings chunk, so the second one is the baseline.
  await openSettingsAndMeasure(page);
  const baseline = await openSettingsAndMeasure(page);

  // Card play has begun (after the pass): from here, slow the CPU to a
  // phone's and count only what runs on the main thread from now on.
  const tricks = page.locator('.t-trick-counter').first();
  await expect(tricks).toHaveText(/trick 2 \/ 13/i, { timeout: 30_000 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  await page.evaluate(() => {
    (window as unknown as Probe).__stalls = [];
  });
  await expect(tricks).toHaveText(/trick 4 \/ 13/i, { timeout: 60_000 }); // eight searches at least
  const stalls = await page.evaluate(() => (window as unknown as Probe).__stalls);
  const total = stalls.reduce((a, b) => a + b, 0);
  expect(total, `main-thread stalls (ms): ${stalls.map((d) => Math.round(d)).join(', ')}`).toBeLessThan(1_200);

  // And a tap mid-play lands at once. The budget is the unthrottled render at
  // 6× (a 150 ms floor, since a sub-frame baseline is noise) plus one long
  // frame at this speed; a Strategist search on the main thread costs
  // 200–350 ms here, so it would not fit. The stall total above is the
  // primary guard; this is the user-visible symptom of the same thing.
  const throttled = await openSettingsAndMeasure(page);
  const budget = Math.max(6 * baseline, 150) + 200;
  const tapLine = `tap → dialog: ${Math.round(throttled)} ms at 6× CPU vs ${Math.round(baseline)} ms unthrottled (budget ${Math.round(budget)} ms)`;
  // The numbers ride along in the report (the nightly repeat keeps them),
  // so a drift towards the budget is visible before it fails.
  testInfo.annotations.push(
    { type: 'main-thread stalls', description: `${Math.round(total)} ms over ${stalls.length} gaps (budget 1200 ms)` },
    { type: 'tap latency', description: tapLine },
  );
  expect(throttled, tapLine).toBeLessThan(budget);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
});
