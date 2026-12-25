// The home screen keeps nine games up front and the rest behind one door, "The back room". A spec that
// starts a game from behind it (Whist, the game most specs play) opens the door first.

import type { Page } from '@playwright/test';

/** Open the back room if it is shut. It stands open already for a profile with a record at one of its games. */
export async function openBackRoom(page: Page): Promise<void> {
  const door = page.getByRole('dialog').getByRole('button', { name: /^The back room/ });
  if ((await door.getAttribute('aria-expanded')) !== 'true') await door.click();
}
