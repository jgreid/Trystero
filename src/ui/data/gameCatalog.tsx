// UI-side catalog of the games: the def, era and tagline the home index and
// the table need. The intro paragraph and the numbered concept cards are in
// gameCopy.tsx, which loads with the intro page and the Rules tab (4.6: they
// were 20 KB of the first paint). Ported from the Stage 1 artifact.

import {
  bridge,
  bridgeImps,
  cutthroatWhist,
  diminishingWhist,
  euchre,
  hearts,
  knockoutWhist,
  ninetyNine,
  fiveHundred,
  blackMaria,
  pitch,
  bidWhist,
  pinochle,
  rook,
  skat,
  mutedHorn,
  underTheRose,
  ohHell,
  romanianWhist,
  contractWhist,
  sloppySeconds,
  spades,
  whist,
  wizard,
  type GameId,
} from '../../games/index.js';
import type { GameDef } from '../../core/types.js';

/** The registry's own key type (`keyof typeof GAMES`), re-exported for the UI. */
export type { GameId };

export interface GameCatalogEntry {
  readonly id: GameId;
  readonly def: GameDef;
  readonly era: string;
  readonly tagline: string;
}

export const GAME_CATALOG: Readonly<Record<GameId, GameCatalogEntry>> = {
  sloppySeconds: {
    id: 'sloppySeconds',
    def: sloppySeconds,
    era: 'c. 1998',
    tagline: 'Score second.',
  },
  whist: {
    id: 'whist',
    def: whist,
    era: '1742',
    tagline: 'Partners. Trump. Odd tricks.',
  },
  cutthroatWhist: {
    id: 'cutthroatWhist',
    def: cutthroatWhist,
    era: '—',
    tagline: 'Whist, every player for themselves.',
  },
  ohHell: {
    id: 'ohHell',
    def: ohHell,
    era: '1930s',
    tagline: 'Bid exactly. Someone must miss.',
  },
  hearts: {
    id: 'hearts',
    def: hearts,
    era: '1880s',
    tagline: 'Avoid the queen. Or take her all.',
  },
  wizard: {
    id: 'wizard',
    def: wizard,
    era: '1984',
    tagline: 'Demons win. Jesters lose.',
  },
  diminishingWhist: {
    id: 'diminishingWhist',
    def: diminishingWhist,
    era: '—',
    tagline: 'Hand sizes shrink. Then start over.',
  },
  spades: {
    id: 'spades',
    def: spades,
    era: '1930s',
    tagline: 'Partners. Spades win.',
  },
  bridge: {
    id: 'bridge',
    def: bridge,
    era: '1920s',
    tagline: 'The auction. The dummy. The contract.',
  },
  bridgeImps: {
    id: 'bridgeImps',
    def: bridgeImps,
    era: '1960s',
    tagline: 'Bridge scored against a field.',
  },
  euchre: {
    id: 'euchre',
    def: euchre,
    era: '1850s',
    tagline: 'Bowers. Five tricks. Ten points.',
  },
  knockoutWhist: {
    id: 'knockoutWhist',
    def: knockoutWhist,
    era: '1900s',
    tagline: 'Take a trick or go home.',
  },
  ninetyNine: {
    id: 'ninetyNine',
    def: ninetyNine,
    era: '1968',
    tagline: 'Your discard is your bid.',
  },
  fiveHundred: {
    id: 'fiveHundred',
    def: fiveHundred,
    era: '1900s',
    tagline: 'Bid it. Make it. Or lose it.',
  },
  blackMaria: {
    id: 'blackMaria',
    def: blackMaria,
    era: '1939',
    tagline: 'The queen brought her king and her ace.',
  },
  romanianWhist: {
    id: 'romanianWhist',
    def: romanianWhist,
    era: '—',
    tagline: 'One card to eight and back. Every miss costs.',
  },
  contractWhist: {
    id: 'contractWhist',
    def: contractWhist,
    era: '1930s',
    tagline: 'Seven down to one and back. Nominate your tricks.',
  },
  pitch: {
    id: 'pitch',
    def: pitch,
    era: '1850s',
    tagline: 'Six cards. Four points. One brave bid.',
  },
  bidWhist: {
    id: 'bidWhist',
    def: bidWhist,
    era: '1900s',
    tagline: 'Uptown, downtown, or no trump at all.',
  },
  pinochle: {
    id: 'pinochle',
    def: pinochle,
    era: '1880s',
    tagline: 'Count your meld, then go and earn the rest.',
  },
  rook: {
    id: 'rook',
    def: rook,
    era: '1900s',
    tagline: 'No kings, no queens: four colours and one bird.',
  },
  skat: {
    id: 'skat',
    def: skat,
    era: '1810s',
    tagline: 'One against two, and the bidding is a dare.',
  },
  mutedHorn: {
    id: 'mutedHorn',
    def: mutedHorn,
    era: '2026',
    tagline: 'One table, one side, and almost nothing you may say.',
  },
  underTheRose: {
    id: 'underTheRose',
    def: underTheRose,
    era: '2026',
    tagline: 'Every card face up. Every bid a secret.',
  },
};

/**
 * Games in the registry that the table cannot seat yet: they are played from
 * the text seat and measured in the Lab, and stay off the picker until their
 * screens exist (The Muted Horn needs a claim step and a postcard).
 */
export const NOT_AT_THE_TABLE_YET: readonly GameId[] = [];

/**
 * Games teased on the picker as "coming next". Kept here, beside the catalog,
 * so a shipped game cannot linger in the teaser: tests/ui/gameCatalog.test.ts
 * fails when a name here matches a catalog entry (Euchre did, 2026-10 to 12).
 */
export const COMING_NEXT: readonly string[] = [];

export const GAME_ORDER: readonly GameId[] = [
  'sloppySeconds',
  'whist',
  'cutthroatWhist',
  'ohHell',
  'hearts',
  'wizard',
  'diminishingWhist',
  'spades',
  'bridge',
  'bridgeImps',
  'euchre',
  'knockoutWhist',
  'ninetyNine',
  'fiveHundred',
  'blackMaria',
  'romanianWhist',
  'contractWhist',
  'pitch',
  'bidWhist',
  'pinochle',
  'rook',
  'skat',
  'mutedHorn',
  'underTheRose',
] as const;

/**
 * The home screen's front page: nine games, the ones played most at this table, in that order (5.2; 4.7 had
 * twelve, in the order a new player is likely to know them). The rest are the back room, a tap away on the
 * same screen, and it stands open for anyone with a record at one of its games.
 */
export const FRONT_PAGE: readonly GameId[] = ['hearts', 'bridge', 'mutedHorn', 'underTheRose', 'wizard', 'pinochle', 'spades', 'euchre', 'sloppySeconds'];

/** A game offered as a choice inside another's intro, not as a game of its own on the home screen. */
export const VARIANT_OF: Readonly<Partial<Record<GameId, GameId>>> = { bridgeImps: 'bridge' };

/** The games picked between on one intro: a front-page game with its variants, each under the word for its way of scoring. */
export const VARIANT_CHOICE: Readonly<Partial<Record<GameId, string>>> = { bridge: 'Total points', bridgeImps: 'Against a field (IMPs)' };
/** The game and its variants, the game itself first; one entry when it has none. */
export const variantsOf = (id: GameId): readonly GameId[] => {
  const base = VARIANT_OF[id] ?? id;
  return [base, ...GAME_ORDER.filter((g) => VARIANT_OF[g] === base)];
};
/** The way of scoring a game's tile opens on, where that is not the game itself: Bridge opens against a field (5.2). */
export const OPENS_ON: Readonly<Partial<Record<GameId, GameId>>> = { bridge: 'bridgeImps' };
/**
 * The game a tile opens: the tile's own, or for a game with variants the one this player last used. That is
 * the game at the table when it is one of them, else the only one they have finished a match of, else `OPENS_ON`.
 */
export function openingVariant(id: GameId, atTable: GameId | undefined, played: (id: GameId) => boolean): GameId {
  const family = variantsOf(id);
  if (family.length === 1) return id;
  if (atTable !== undefined && family.includes(atTable)) return atTable;
  const known = family.filter(played);
  return known.length === 1 ? known[0]! : OPENS_ON[id] ?? id;
}
/** Every other game, in the catalog's order. */
export const BACK_ROOM: readonly GameId[] = GAME_ORDER.filter((id) => !FRONT_PAGE.includes(id) && VARIANT_OF[id] === undefined);

/**
 * Scoreboard kind hint per game. Drives which scoreboard component renders in
 * the sidebar. 'suits' is the Sloppy-Seconds per-suit grid; 'tricks' is the
 * Whist/Oh Hell/Wizard/Diminishing Whist tricks-board; 'avoidance' is the
 * Hearts running board.
 */
export type ScoreboardKind = 'suits' | 'tricks' | 'avoidance';

export const scoreboardKind: Readonly<Record<GameId, ScoreboardKind>> = {
  sloppySeconds: 'suits',
  whist: 'tricks',
  cutthroatWhist: 'tricks',
  ohHell: 'tricks',
  hearts: 'avoidance',
  wizard: 'tricks',
  diminishingWhist: 'tricks',
  spades: 'tricks',
  bridge: 'tricks',
  bridgeImps: 'tricks',
  euchre: 'tricks',
  knockoutWhist: 'tricks',
  ninetyNine: 'tricks',
  fiveHundred: 'tricks',
  blackMaria: 'avoidance',
  romanianWhist: 'tricks',
  contractWhist: 'tricks',
  pitch: 'tricks',
  bidWhist: 'tricks',
  pinochle: 'tricks',
  rook: 'tricks',
  skat: 'tricks',
  mutedHorn: 'tricks',
  underTheRose: 'tricks',
};
