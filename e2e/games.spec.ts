// Per-game smoke: every game in the catalog must reach a playable table.
//
// This catches three real failure modes the unit suite can't:
//   1. A game's intro page crashes on render (catalog/JSX bug).
//   2. The deal pipeline throws for a particular def (missing botHints, etc.).
//   3. The hand fan fails to mount for a game's hand size (e.g. variable
//      hand size in Knockout Whist tripping the layout).
//
// We assert presence of the per-seat hand fan, which is the canonical
// "table is playable" signal.

import { expect, test } from '@playwright/test';

// Picker tile button names are formed from the button's concatenated
// text content (name + era + tagline), so anchored regexes won't match.
// Each tile's GAME NAME is unique within the catalog, so a substring
// match suffices. .first() defends against future tiles whose tagline
// or era happens to share a word.
const GAMES: ReadonlyArray<{ readonly name: RegExp; readonly id: string }> = [
  { name: /sloppy seconds/i, id: 'sloppySeconds' },
  { name: /whist/i, id: 'whist' }, // matches Whist (.first()) before Diminishing Whist
  { name: /cutthroat whist/i, id: 'cutthroatWhist' },
  { name: /oh hell/i, id: 'ohHell' },
  { name: /hearts/i, id: 'hearts' },
  { name: /maxwell/i, id: 'wizard' },
  { name: /diminishing whist/i, id: 'diminishingWhist' },
  { name: /spades/i, id: 'spades' },
  { name: /bridge/i, id: 'bridge' }, // opens in the auction; the hand fan still mounts
  { name: /^bridge/i, id: 'bridgeImps' }, // same play as Bridge, scored against a field: a choice on Bridge's own page
  { name: /euchre/i, id: 'euchre' }, // opens in trump selection; the hand fan still mounts
  { name: /knockout whist/i, id: 'knockoutWhist' }, // seven cards, turned trump
  { name: /ninety-nine/i, id: 'ninetyNine' }, // three players; opens on the bid-by-discard picker
  { name: /five hundred/i, id: 'fiveHundred' }, // opens in the auction, ten cards
  { name: /black maria/i, id: 'blackMaria' }, // three players; opens on the pass, seventeen cards
  { name: /romanian whist/i, id: 'romanianWhist' }, // opens on a one-card hand
  { name: /contract whist/i, id: 'contractWhist' },
  { name: /^pitch/i, id: 'pitch' }, // opens in the auction, six cards; the first card led names trump
  { name: /bid whist/i, id: 'bidWhist' }, // opens in the auction, twelve cards; the bidder names trump and takes a kitty of six
  { name: /pinochle/i, id: 'pinochle' }, // opens in the auction, twelve cards from a 48-card pack; the bidder names trump, then the exchange and the meld
  { name: /rook/i, id: 'rook' }, // opens in the auction, nine cards from the 41-card Rook pack; the bidder takes the nest and names trump
  { name: /^skat/i, id: 'skat' }, // three players; opens in the bidding by numbers, ten cards from a 32-card pack
  { name: /the muted horn/i, id: 'mutedHorn' }, // co-operative; opens on the briefing (an order to take), ten cards
  { name: /under the rose/i, id: 'underTheRose' }, // opens on the card to turn face down, seven cards; then every hand face up
];

for (const game of GAMES) {
  test(`${game.id}: picker → intro → table reaches a playable hand`, async ({ page }) => {
    // Wipe storage so every test starts on the picker (not a resumed match).
    await page.addInitScript(() => window.localStorage.clear());
    await page.goto('/');

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible({ timeout: 10_000 });

    // Picker: tile labelled with game name. The games off the front page are behind one door (4.7).
    await dialog.getByRole('button', { name: /^The back room/ }).click();
    await dialog.getByRole('button', { name: game.name }).first().click();
    if (game.id === 'bridgeImps') await page.getByRole('button', { name: 'Against a field (IMPs)' }).click();

    // Intro: Begin advances to the table.
    await page.getByRole('button', { name: /^begin$/i }).click();

    // Welcome modal closes.
    await expect(dialog).not.toBeVisible();

    // The seat-0 interactive surface mounts. For most games that's the hand
    // fan (playing/bidding); Hearts opens in the passing phase, which renders
    // the pass picker instead. Either is the canonical "table is playable"
    // signal — both carry seat-0's cards and prove the deal pipeline ran.
    await expect(
      page
        .getByLabel(/Your hand: \d+ cards?/)
        .or(page.getByLabel(/Pass \d+ cards?/))
        .or(page.getByLabel(/Bid with \d+ cards/))
        .or(page.getByLabel('Turn one card face down')),
    ).toBeVisible({ timeout: 10_000 });
  });
}

// "Full rules" on a game's intro opens that game's rules, whatever game is at
// the table, and closing them returns to the intro (smoke test 2026-12-08: it
// opened the Settings of the game at the table, on the Game tab).
test('full rules on an intro shows the rules of the game picked, then returns to its intro', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.clear());
  await page.goto('/');
  const welcome = page.getByRole('dialog');
  await welcome.getByRole('button', { name: /^The back room/ }).click();
  await welcome.getByRole('button', { name: /^pitch/i }).first().click();
  await page.getByRole('button', { name: /^full rules$/i }).click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await expect(settings).toBeVisible();
  await expect(settings.getByText('Pitch', { exact: true })).toBeVisible();
  await expect(settings.getByText(/history/i).first()).toBeVisible({ timeout: 10_000 });
  await page.keyboard.press('Escape');
  await expect(settings).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^full rules$/i })).toBeVisible();
  await expect(page.getByRole('dialog').getByText('Pitch', { exact: true }).first()).toBeVisible();
});
