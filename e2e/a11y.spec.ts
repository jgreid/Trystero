// Accessibility pass (V3_HARDENING_PLAN E8): axe finds no serious or critical
// violations on the four main screens — the game picker, a game's intro, the
// table mid-hand, and Settings — in both themes and in the looks that paint their own palette. The bots play under the
// splash while axe runs, so the intro's call to action may read "Restart".

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

async function expectNoSeriousViolations(page: Page, screen: string): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  const serious = results.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id} (${v.impact}): ${v.nodes.length} node(s), e.g. ${v.nodes[0]?.target.join(' ')}`);
  expect(serious, `${screen}: ${serious.join('\n')}`).toEqual([]);
}

for (const theme of ['night', 'light'] as const) {
  test(`${theme} theme: the picker, an intro, the table and Settings have no serious axe violations`, async ({ page }) => {
    if (theme === 'light') {
      await page.addInitScript(() => {
        window.localStorage.setItem('trystero:v1', JSON.stringify({ version: 1, settings: { theme: 'light' } }));
      });
    }
    await page.goto('/?seed=11');
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
    // The saved theme is on <html> before the first paint (src/ui/main.tsx), so
    // nothing fades from the night palette. When it was applied by an effect,
    // ~100 colour transitions ran here and axe could measure mid-fade colours.
    const colourFades = await page.evaluate(
      () =>
        document
          .getAnimations()
          .filter((a) => a instanceof CSSTransition && /(^|-)color$/.test(a.transitionProperty) && a.transitionProperty !== 'outline-color')
          .length,
    );
    expect(colourFades, 'no palette fade on load').toBe(0);
    await expectNoSeriousViolations(page, `${theme} picker`);

    await page.getByRole('button', { name: /whist/i }).first().click();
    await expect(page.getByRole('button', { name: /^(begin|restart whist)$/i })).toBeVisible();
    await expectNoSeriousViolations(page, `${theme} intro`);

    await page.getByRole('button', { name: /^(begin|restart whist)$/i }).click();
    await expect(page.getByLabel(/Your hand: \d+ cards?/)).toBeVisible({ timeout: 10_000 });
    await expectNoSeriousViolations(page, `${theme} table`);

    await page.getByRole('button', { name: /settings/i }).first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expectNoSeriousViolations(page, `${theme} settings`);
  });
}

// A look with a palette of its own paints it over either theme, from a stylesheet
// of its own; the same four screens. Ledger is non-photo blue, navy ink and one
// red; Shanghai is ivory and gold on lacquer and jade; Tokyo is ink on paper.
for (const [look, name, ground] of [
  ['ledger', 'Ledger', '#e6f0f4'],
  ['shanghai', 'Shanghai', '#0b0908'],
  ['tokyo', 'Tokyo', '#f4efe4'],
] as const) {
  test(`the ${name} look: the picker, an intro, the table and Settings have no serious axe violations`, async ({ page }) => {
    await page.addInitScript((id) => {
      window.localStorage.setItem('trystero:v1', JSON.stringify({ version: 1, settings: { look: id } }));
    }, look);
    await page.goto('/?seed=11');
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
    // The look's stylesheet is a lazy chunk: measure once its ground is painted.
    await expect
      .poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--t-bg').trim()), { timeout: 10_000 })
      .toBe(ground);
    await expectNoSeriousViolations(page, `${look} picker`);

    await page.getByRole('button', { name: /whist/i }).first().click();
    await expect(page.getByRole('button', { name: /^(begin|restart whist)$/i })).toBeVisible();
    await expectNoSeriousViolations(page, `${look} intro`);

    await page.getByRole('button', { name: /^(begin|restart whist)$/i }).click();
    await expect(page.getByLabel(/Your hand: \d+ cards?/)).toBeVisible({ timeout: 10_000 });
    await expectNoSeriousViolations(page, `${look} table`);

    await page.getByRole('button', { name: /settings/i }).first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expectNoSeriousViolations(page, `${look} settings`);
  });
}
