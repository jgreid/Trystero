// Game registry. Adding a game is two lines: import + push.

import type { GameDef } from '../core/types.js';
import { sloppySeconds } from './sloppySeconds.js';
import { whist } from './whist.js';
import { ohHell } from './ohHell.js';
import { hearts } from './hearts.js';
import { wizard } from './wizard.js';
import { diminishingWhist } from './diminishingWhist.js';
import { spades } from './spades.js';

export const GAMES: Readonly<Record<string, GameDef>> = {
  sloppySeconds,
  whist,
  ohHell,
  hearts,
  wizard,
  diminishingWhist,
  spades,
};

export const ALL_GAMES: readonly GameDef[] = [
  sloppySeconds,
  whist,
  ohHell,
  hearts,
  wizard,
  diminishingWhist,
  spades,
];

export { sloppySeconds, whist, ohHell, hearts, wizard, diminishingWhist, spades };
