// Bridge end-to-end: open a contract, reach the exposed dummy, and play as
// the declarer — the human's own cards AND the dummy's (V3_HARDENING_PLAN F5).
// Asserts the dummy is exposed, that at least one card is played from it, and
// that no uncaught page error fires. Stops a few cards in — all 13 tricks
// work, but are too slow for a per-test CI budget.
//
// A fixed `?seed=` (E5) makes the deal AND every bot decision reproducible
// (the bots' PRNG streams are seeded from it too), so this is the same hand
// every run. With seed 28 the scripted human — open 1NT at the first chance,
// then pass — becomes the declarer of 1NT. The test used to deal at random and
// restart whenever the human ended up as the dummy (about a third of deals);
// if a change to the Bridge bots or the deal ever moves the contract away from
// the human, the first assertion below says so instead of silently testing a
// different path. Other seeds that give a human declarer: 8, 10, 16, 20.

import { expect, test } from '@playwright/test';

const SEED = 28;

test('bridge: auction → contract → dummy exposed → declarer plays dummy', async ({ page }) => {
  test.setTimeout(150_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await page.addInitScript(() => window.localStorage.clear());
  await page.goto(`/?seed=${SEED}`);

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible({ timeout: 10_000 });
  await dialog.getByRole('button', { name: /bridge/i }).first().click();
  await page.getByRole('button', { name: /^(begin|restart)/i }).click();
  await expect(dialog).not.toBeVisible();

  const auction = page.getByRole('group', { name: 'Auction call picker' });
  const open1NT = auction.getByRole('button', { name: /^Bid 1 no-trump$/ });
  const pass = auction.getByRole('button', { name: /^Pass$/ });
  const dummyLabel = page.getByText(/^Dummy ·/);
  const declarerPeek = page.getByText(/^Declarer ·/);
  const dummyHand = page.getByRole('group', { name: /^Dummy hand/ });
  const ownHand = page.getByRole('group', { name: /^Your hand/ });

  let opened = false;
  let ownPlays = 0;
  let dummyPlays = 0;
  for (let i = 0; i < 400 && !(ownPlays >= 2 && dummyPlays >= 2); i++) {
    // The seed makes the human the declarer; seeing the kibitzer peek means
    // the human became the dummy — the seed no longer does what it says.
    expect(await declarerPeek.isVisible().catch(() => false), `seed ${SEED} should make the human declare`).toBe(false);

    if (await auction.isVisible().catch(() => false)) {
      if (!opened && (await open1NT.isEnabled().catch(() => false))) {
        await open1NT.click();
        opened = true;
        continue;
      }
      if (await pass.isEnabled().catch(() => false)) {
        await pass.click();
        continue;
      }
    }
    const dummyCard = dummyHand.getByRole('button', { name: /^Play / }).first();
    if (await dummyCard.isVisible().catch(() => false)) {
      await dummyCard.click();
      dummyPlays++;
      continue;
    }
    const ownCard = ownHand.getByRole('button', { name: /^Play / }).first();
    if (await ownCard.isVisible().catch(() => false)) {
      await ownCard.click();
      ownPlays++;
      continue;
    }
    await page.waitForTimeout(200);
  }

  expect(opened, 'the human opened 1NT').toBe(true);
  await expect(dummyLabel).toBeVisible();
  expect(ownPlays, 'the declarer played from their own hand').toBeGreaterThanOrEqual(2);
  expect(dummyPlays, 'the declarer played from the dummy').toBeGreaterThanOrEqual(2);
  expect(pageErrors, `no uncaught page errors:\n${pageErrors.join('\n')}`).toEqual([]);
});

// A defender's view: the dummy at a side seat stays inside its seat panel,
// clear of the seat's trick count (smoke test 2026-12-08: its four suit rows
// overran the felt's fixed middle row, clipping the clubs).
test('bridge: a side-seat dummy fits its panel', async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => window.localStorage.clear());
  await page.setViewportSize({ width: 1440, height: 900 });
  // Seed 10: South opens 1♦ and passes after; East-West buy the contract and
  // the dummy comes down at a side seat. (Seed 7 served until the bots learned
  // to answer an overcall: there North now bids on and North-South declare.)
  await page.goto('/?seed=10');
  await page.getByRole('dialog').getByRole('button', { name: /bridge/i }).first().click();
  await page.getByRole('button', { name: /^(begin|restart)/i }).click();
  await page.getByRole('button', { name: 'I know it' }).click();
  const auction = page.getByRole('group', { name: 'Auction call picker' });
  await auction.getByRole('button', { name: /^Bid 1 diamonds$/ }).click();
  const dummy = page.getByRole('group', { name: /^Dummy hand/ });
  const lead = page.getByRole('button', { name: /^Play / }).first();
  for (let i = 0; i < 6 && !(await dummy.isVisible()); i++) {
    const pass = auction.getByRole('button', { name: /^Pass$/ });
    await expect(pass.or(lead).or(dummy).first()).toBeVisible({ timeout: 20_000 });
    if (await pass.isVisible()) await pass.click();
    else if (await lead.isVisible()) await lead.click();
  }
  await expect(dummy, 'seed 10 should leave South defending with the dummy at a side seat').toBeVisible({ timeout: 20_000 });
  const side = page.locator('.t-felt-east, .t-felt-west').filter({ has: dummy });
  await expect(side).toHaveCount(1);
  const panel = (await side.boundingBox())!;
  const box = (await dummy.boundingBox())!;
  expect(box.y + box.height, 'the dummy runs out of its seat panel').toBeLessThanOrEqual(panel.y + panel.height);
  // Partners count tricks together (the goal bar has the side's count), so the
  // seat has no count of its own to collide with the dummy (it once sat on it).
  await expect(side.getByText(/^\d+ tricks?$/)).toHaveCount(0);
});

// The wide table is one screen (2026-12-09): at a laptop window and on an iPad
// on its side the page does not scroll, and the bidding box, the viewer's seat
// strip and the whole hand are in view together during the auction, the
// tallest state the felt has.
for (const [width, height] of [[1440, 900], [1280, 720], [1024, 700]] as const) {
  test(`bridge: the auction fits one screen at ${width} × ${height}`, async ({ page }) => {
    await page.addInitScript(() => window.localStorage.clear());
    await page.setViewportSize({ width, height });
    await page.goto('/?seed=7');
    await page.getByRole('dialog').getByRole('button', { name: /bridge/i }).first().click();
    await page.getByRole('button', { name: /^(begin|restart)/i }).click();
    const auction = page.getByRole('group', { name: 'Auction call picker' });
    await expect(auction).toBeVisible();
    // The boxes are read one after another while the table settles after the deal (WebKit in CI read the hand
    // before the seat strip had come to rest, 5 px apart): the same bounds, held to once the layout is still.
    await expect(async () => {
      const scrolls = await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight + 1);
      expect(scrolls, 'the page scrolls').toBe(false);
      const hand = (await page.getByLabel(/Your hand: 13 cards/).boundingBox())!;
      expect(hand.y + hand.height, 'the hand runs off the screen').toBeLessThanOrEqual(height);
      const box = (await auction.boundingBox())!;
      const south = (await page.locator('.t-felt-south').boundingBox())!;
      expect(box.y, 'the bidding box starts above the felt').toBeGreaterThanOrEqual((await page.locator('.t-felt').boundingBox())!.y);
      expect(box.y + box.height, 'the bidding box runs into the seat strip').toBeLessThanOrEqual(south.y + 1);
      expect(south.y + south.height, 'the seat strip is under the hand').toBeLessThanOrEqual(hand.y + 1);
    }).toPass({ timeout: 5_000 });
  });
}

// The same screen where it is tightest (5.3.1). The test above failed about one run in forty, in every browser,
// and was taken for a flake: the bots' names are drawn at random, an eleven-letter one broke mid-word in its
// seat at 1024 px, and the taller row pushed the viewer's strip 9 px under the hand. In New York and London,
// whose heads are taller, the strip stood under the hand at this size whatever the names. So: every look, with
// the three longest regulars seated (the names are set on the page, since nothing but chance seats them).
for (const look of ['parlor', 'ledger', 'theatre'] as const) {
  test(`bridge: the auction fits a 1024 × 700 screen with the longest names (${look})`, async ({ page }) => {
    await page.addInitScript((l) => {
      window.localStorage.clear();
      window.localStorage.setItem('trystero:v1', JSON.stringify({ version: 1, settings: { look: l } }));
    }, look);
    await page.setViewportSize({ width: 1024, height: 700 });
    await page.goto('/?seed=7');
    await page.getByRole('dialog').getByRole('button', { name: /bridge/i }).first().click();
    await page.getByRole('button', { name: /^(begin|restart)/i }).click();
    await expect(page.getByRole('group', { name: 'Auction call picker' })).toBeVisible();
    await page.evaluate(() => {
      const long = ['Perlimpinpin', 'Spongiatosta', 'Frothingham'];
      document.querySelectorAll('.t-felt .t-seat-name').forEach((name, i) => {
        name.textContent = long[i % 3]!;
        name.setAttribute('data-long', 'true');
      });
      window.dispatchEvent(new Event('resize'));
    });
    await expect(async () => {
      const lines = await page.locator('.t-felt .t-seat-name').evaluateAll((names) =>
        names.map((n) => Math.round(n.getBoundingClientRect().height / parseFloat(getComputedStyle(n).lineHeight))));
      expect(lines, 'a name breaks onto a second line').toEqual([1, 1, 1]);
      const hand = (await page.getByLabel(/Your hand: 13 cards/).boundingBox())!;
      const south = (await page.locator('.t-felt-south').boundingBox())!;
      expect(south.y + south.height, 'the seat strip is under the hand').toBeLessThanOrEqual(hand.y + 1);
      const box = (await page.getByRole('group', { name: 'Auction call picker' }).boundingBox())!;
      expect(box.y + box.height, 'the bidding box runs into the seat strip').toBeLessThanOrEqual(south.y + 1);
    }).toPass({ timeout: 5_000 });
  });
}
