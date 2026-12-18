// Game registry. Adding a game is two lines: import + a `GAMES` entry.

import type { GameDef } from '../core/types.js';
import { sloppySeconds } from './sloppySeconds.js';
import { cutthroatWhist, whist } from './whist.js';
import { ohHell } from './ohHell.js';
import { hearts } from './hearts.js';
import { wizard } from './wizard.js';
import { diminishingWhist } from './diminishingWhist.js';
import { spades } from './spades.js';
import { bridge, bridgeImps } from './bridge.js';
import { euchre } from './euchre.js';
import { knockoutWhist } from './knockoutWhist.js';
import { ninetyNine } from './ninetyNine.js';
import { fiveHundred } from './fiveHundred.js';
import { blackMaria } from './blackMaria.js';
import { romanianWhist } from './romanianWhist.js';
import { contractWhist } from './contractWhist.js';
import { pitch } from './pitch.js';
import { bidWhist } from './bidWhist.js';
import { pinochle } from './pinochle.js';
import { rook } from './rook.js';
import { skat } from './skat.js';
import { mutedHorn } from './mutedHorn.js';
import { underTheRose } from './underTheRose.js';

/**
 * Every shipped game, keyed by its `GameDef.id`. Keys are typed (`GameId`);
 * code holding an untrusted string (a URL, a saved blob, a wire message) goes
 * through `gameById`, never `GAMES[id]`.
 */
export const GAMES = {
  sloppySeconds,
  whist,
  cutthroatWhist,
  ohHell,
  hearts,
  wizard,
  diminishingWhist,
  spades,
  bridge,
  bridgeImps,
  euchre,
  knockoutWhist,
  ninetyNine,
  fiveHundred,
  blackMaria,
  romanianWhist,
  contractWhist,
  pitch,
  bidWhist,
  pinochle,
  rook,
  skat,
  mutedHorn,
  underTheRose,
} as const satisfies Readonly<Record<string, GameDef>>;

/** The id of a shipped game. */
export type GameId = keyof typeof GAMES;

/** Every shipped game, in registry order. */
export const ALL_GAMES: readonly GameDef[] = Object.values(GAMES);

/** Is `id` the id of a shipped game? Own keys only — `'toString'` is not a game. */
export function isGameId(id: string): id is GameId {
  return Object.hasOwn(GAMES, id);
}

/** The shipped game with this id, or null for anything else (unknown, empty, prototype keys). */
export function gameById(id: string): GameDef | null {
  return isGameId(id) ? GAMES[id] : null;
}

export { sloppySeconds, whist, cutthroatWhist, ohHell, hearts, wizard, diminishingWhist, spades, bridge, bridgeImps, euchre, knockoutWhist, ninetyNine, fiveHundred, blackMaria, romanianWhist, contractWhist, pitch, bidWhist, pinochle, rook, skat, mutedHorn, underTheRose };
