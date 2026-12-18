// The deal each game's guided first hand is played on (4.0), and how many
// hands the coach stays for. Loaded with the coach's chunk when a lesson starts.
//
// `deal` is a deal seed found by `bin/find-lesson-deals.ts`: a hand on which
// the coach's advice, followed, goes well for the player in seat 0 and meets
// several different situations (a trick won, one given up, a trump, a
// discard). Re-run the script when a rule or the recommended bot changes; a
// stale seed still deals a legal hand, only a less instructive one.
// A game whose first hand is a card or two is guided for more (`hands`).

import type { GameId } from './gameCatalog.js';
import type { SettingsSnapshot } from './persistence.js';

export const LESSON_DEALS: Readonly<Record<GameId, { readonly deal: number; readonly hands?: number }>> = {
  sloppySeconds: { deal: 3991144993 },
  whist: { deal: 3343039798 },
  cutthroatWhist: { deal: 4220253755 },
  ohHell: { deal: 2962220828 },
  hearts: { deal: 426995178 },
  wizard: { deal: 3487194810, hands: 3 },
  diminishingWhist: { deal: 3452942771 },
  spades: { deal: 1008401093 },
  bridge: { deal: 691061199 },
  bridgeImps: { deal: 691061199 },
  euchre: { deal: 3991144993 },
  knockoutWhist: { deal: 1807171426 },
  ninetyNine: { deal: 346883668 },
  fiveHundred: { deal: 86017387 },
  blackMaria: { deal: 118446674 },
  romanianWhist: { deal: 2690050691, hands: 5 },
  contractWhist: { deal: 1573023860 },
  pitch: { deal: 1497107190 },
  bidWhist: { deal: 3726532658 },
  pinochle: { deal: 1268690684 },
  rook: { deal: 55959660 },
  skat: { deal: 2580915106 },
  mutedHorn: { deal: 1 },
  underTheRose: { deal: 2725247265 },
};

/** `settings` with a lesson started for `game`: the table at the Beginner level, the coach on for the lesson's hands. */
export function withLesson(settings: SettingsSnapshot, game: GameId): SettingsSnapshot {
  return { ...settings, density: { ...settings.density, [game]: 'learn' }, guide: { game, left: LESSON_DEALS[game].hands ?? 1 } };
}
