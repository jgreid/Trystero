// The home screen's library filters (3.1 redesign step 5): what players choose a game
// on. Players, partnerships and bidding are read from each GameDef; length is
// measured, not guessed.
//
// Length = tricks in a match at the default target, from the Playtest Lab
// baselines (lab/baselines/<game>.json, matchShape.hands × tricks a hand,
// 60 matches each, Dec 2026): quick under ~80 tricks, long over ~150. It is a
// table rather than an import so the Lab's JSON stays out of the bundle; re-check
// it when a default target or a game's hand size changes.

import { seatChoices } from '../../core/types.js';
import type { GameDef, SeatCount } from '../../core/types.js';
import type { GameId } from './gameCatalog.js';

export type MatchLength = 'quick' | 'medium' | 'long';

export const MATCH_LENGTH: Readonly<Record<GameId, MatchLength>> = {
  knockoutWhist: 'quick', //  6.2 hands, ~25 tricks
  euchre: 'quick', //        12.4 hands × 5 = 62
  diminishingWhist: 'quick', // 9.5 hands, ~66 tricks
  fiveHundred: 'quick', //    7.1 hands × 10 = 71
  contractWhist: 'quick', //  13 hands, 7 → 1 → 7 = 49 tricks
  romanianWhist: 'medium', // 24 hands, 1 → 8 → 1 = 94 tricks
  pitch: 'quick', //         10.6 hands × 6 = 64
  bidWhist: 'quick', //       3.2 hands × 12 = 38
  mutedHorn: 'quick', //      a sitting of 7 lots, ~8 tricks a hand
  underTheRose: 'quick', //   7 hands × 7 = 49 tricks
  pinochle: 'quick', //       6.3 hands × 12 = 76
  rook: 'quick', //           7.8 hands × 9 = 70
  ninetyNine: 'quick', //     6.0 hands × 12 = 72
  skat: 'medium', //         12 deals × 10 = 120
  blackMaria: 'medium', //    5.4 hands × 17 = 91
  cutthroatWhist: 'medium', // 8.1 hands × 13 = 105
  whist: 'quick', //          5.6 hands × 13 = 73 (to 7)
  sloppySeconds: 'medium', // 8.4 hands × 13 = 109
  bridge: 'medium', //        9.9 hands × 13 = 128
  ohHell: 'medium', //       19 hands, 10 → 1 → 10 = 100 tricks
  wizard: 'medium', //       15 rounds, 1 → 15 = 120 tricks
  hearts: 'medium', //       10.9 hands × 13 = 142
  bridgeImps: 'long', //     16 boards × 13 = 208
  spades: 'long', //         24.7 hands × 13 = 321
};

export interface GameTraits {
  readonly players: SeatCount;
  /** Every table size the game offers (Oh Hell: 3, 4, 5, 6). */
  readonly sizes: readonly SeatCount[];
  readonly partners: boolean;
  readonly bidding: boolean;
  readonly length: MatchLength;
}

export function gameTraits(id: GameId, def: GameDef): GameTraits {
  return {
    players: def.seatCount ?? 4,
    sizes: seatChoices(def),
    partners: def.partnerships !== undefined,
    // Tricks are bid for: a bid per seat (Oh Hell, Wizard, Spades), an auction
    // (Bridge, Five Hundred), or a bid laid down in discards (Ninety-Nine).
    bidding: def.bidding !== undefined || def.auction !== undefined || def.passing?.bidOf !== undefined,
    length: MATCH_LENGTH[id],
  };
}

/** One line under a game's name: "4 players · partners · bidding · quick". */
export function traitLine(t: GameTraits): string {
  return [
    t.sizes.length > 1 ? `${Math.min(...t.sizes)} to ${Math.max(...t.sizes)} players` : `${t.players} players`,
    t.partners ? 'partners' : 'no partners',
    t.bidding ? 'bidding' : 'no bidding',
    t.length === 'quick' ? 'quick' : t.length === 'long' ? 'long' : 'medium',
  ].join(' · ');
}

export type FilterId = 'partners' | 'solo' | 'bidding' | 'noBidding' | 'quick' | 'three' | 'crowd';

export const FILTERS: readonly { readonly id: FilterId; readonly label: string }[] = [
  { id: 'partners', label: 'Partners' },
  { id: 'solo', label: 'No partners' },
  { id: 'bidding', label: 'Bidding' },
  { id: 'noBidding', label: 'No bidding' },
  { id: 'quick', label: 'Quick' },
  { id: 'three', label: 'Three players' },
  { id: 'crowd', label: 'Five or six' },
];

const PASSES: Readonly<Record<FilterId, (t: GameTraits) => boolean>> = {
  partners: (t) => t.partners,
  solo: (t) => !t.partners,
  bidding: (t) => t.bidding,
  noBidding: (t) => !t.bidding,
  quick: (t) => t.length === 'quick',
  three: (t) => t.sizes.includes(3),
  crowd: (t) => t.sizes.some((n) => n > 4),
};

/** Opposite filters: turning one on turns its opposite off. */
export const OPPOSITE: Readonly<Partial<Record<FilterId, FilterId>>> = {
  partners: 'solo',
  solo: 'partners',
  bidding: 'noBidding',
  noBidding: 'bidding',
};

/** A game passes when it passes every filter that is on. */
export function passesFilters(t: GameTraits, on: ReadonlySet<FilterId>): boolean {
  for (const f of on) if (!PASSES[f](t)) return false;
  return true;
}
