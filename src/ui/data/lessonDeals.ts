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
  sloppySeconds: { deal: 230205151 },
  whist: { deal: 997495623 },
  cutthroatWhist: { deal: 3507400538 },
  ohHell: { deal: 3192640900 },
  hearts: { deal: 1772624507 },
  wizard: { deal: 1201992462, hands: 3 },
  diminishingWhist: { deal: 1596773274 },
  spades: { deal: 3816904118 },
  bridge: { deal: 691061199 },
  bridgeImps: { deal: 691061199 },
  euchre: { deal: 2836972974 },
  knockoutWhist: { deal: 1596773274 },
  ninetyNine: { deal: 230205151 },
  fiveHundred: { deal: 1008401093 },
  blackMaria: { deal: 1497107190 },
  romanianWhist: { deal: 2690050691, hands: 5 },
  contractWhist: { deal: 2533495083 },
  pitch: { deal: 1078951153 },
  bidWhist: { deal: 4025691944 },
  pinochle: { deal: 579323202 },
};

/** `settings` with a lesson started for `game`: the table at the Beginner level, the coach on for the lesson's hands. */
export function withLesson(settings: SettingsSnapshot, game: GameId): SettingsSnapshot {
  return { ...settings, density: { ...settings.density, [game]: 'learn' }, guide: { game, left: LESSON_DEALS[game].hands ?? 1 } };
}
