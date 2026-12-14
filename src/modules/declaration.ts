// The declaration step of a game whose bid is only a number (Skat): the
// winner of the bidding announces what it will play, from the hand as dealt
// or after taking the kitty. The legal announcements are a matter of form,
// the same for every such hand, so they live here beside the trump-selection
// calls (modules/trumpSelection.ts) and the engine needs no def to list them.
//
//   - Having looked at the kitty: one of the four suits, grand, null, or null
//     ouvert. Nothing else may be announced.
//   - From the hand: the same, marked `hand`, and in a suit or grand also
//     schneider announced, schwarz announced (which includes schneider), or
//     ouvert (which includes both: the declarer undertakes every trick with
//     its cards on the table).
//
// Whether an announcement is worth the bid is the scoring's business: a game
// that comes to less than the bid is legal to announce and is lost.

import type { Declaration } from '../core/types.js';
import { STANDARD_SUITS } from '../core/types.js';

/** The games in the order a picker lays them out: clubs (the dearest suit) down to diamonds, then grand, then null. */
export const DECLARED_GAMES: readonly Declaration['game'][] = ['clubs', 'spades', 'hearts', 'diamonds', 'grand', 'null'];

/** Every announcement open to a declarer who has (`hand` false) or has not (`hand` true) taken the kitty. */
export function legalDeclarations(hand: boolean): readonly Declaration[] {
  const out: Declaration[] = [];
  for (const game of DECLARED_GAMES) {
    if (!hand) {
      out.push({ game });
      if (game === 'null') out.push({ game, ouvert: true });
      continue;
    }
    out.push({ game, hand: true });
    if (game === 'null') {
      out.push({ game, hand: true, ouvert: true });
      continue;
    }
    out.push({ game, hand: true, schneider: true });
    out.push({ game, hand: true, schneider: true, schwarz: true });
    out.push({ game, hand: true, schneider: true, schwarz: true, ouvert: true });
  }
  return out;
}

export function sameDeclaration(a: Declaration, b: Declaration): boolean {
  return (
    a.game === b.game &&
    (a.hand ?? false) === (b.hand ?? false) &&
    (a.schneider ?? false) === (b.schneider ?? false) &&
    (a.schwarz ?? false) === (b.schwarz ?? false) &&
    (a.ouvert ?? false) === (b.ouvert ?? false)
  );
}

/** A declaration rebuilt from untrusted fields: only the known keys, each `true` or absent. */
export function canonicalDeclaration(d: Declaration): Declaration {
  return {
    game: d.game,
    ...(d.hand ? { hand: true as const } : {}),
    ...(d.schneider ? { schneider: true as const } : {}),
    ...(d.schwarz ? { schwarz: true as const } : {}),
    ...(d.ouvert ? { ouvert: true as const } : {}),
  };
}

const GAME_WORD: Readonly<Record<Declaration['game'], string>> = {
  clubs: 'Clubs', spades: 'Spades', hearts: 'Hearts', diamonds: 'Diamonds', grand: 'Grand', null: 'Null',
};

/** "Clubs", "Grand Hand", "Null Ouvert", "Hearts Hand, schneider announced". */
export function declarationName(d: Declaration): string {
  const base = GAME_WORD[d.game];
  if (d.game === 'null') return `${base}${d.ouvert ? ' Ouvert' : ''}${d.hand ? ' Hand' : ''}`;
  const hand = d.hand ? ' Hand' : '';
  if (d.ouvert) return `${base}${hand} Ouvert`;
  if (d.schwarz) return `${base}${hand}, schwarz announced`;
  if (d.schneider) return `${base}${hand}, schneider announced`;
  return `${base}${hand}`;
}

/** Is `game` one of the four trump suits? */
export const isSuitGame = (game: Declaration['game']): game is (typeof STANDARD_SUITS)[number] =>
  (STANDARD_SUITS as readonly string[]).includes(game);
