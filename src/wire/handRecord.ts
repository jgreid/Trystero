// A hand as it was bid and played, in one short string: the calls in the order
// they were made, a bar, then the cards in the order they were played.
//
//   "1NPP3NPPP|4SKS2S7S..."   P pass, X double, R redouble, a bid as level and
//                             strain (C D H S N); a card as rank (2-9 T J Q K A)
//                             and suit (C D H S)
//
// The deal is not in it: a daily board is the same cards for everyone, so the
// record is read against the deal the reader already holds (the browser
// replays it through the engine, src/ui/data/handCompare.ts). Seats are not
// in it either: the engine knows whose turn each call and card was.
//
// The Worker stores it with a friends-board result (dailyLeague.ts) and only
// checks its shape here; it never plays it.

import type { Call, Card, Level, Rank, Strain, Suit } from '../core/types.js';

/** At most 80 calls and 52 cards: a Bridge auction cannot run longer, and the pack has no more. */
export const PLAY_RE = /^(?:[PXR]|[1-7][CDHSN]){0,80}\|(?:[2-9TJQKA][CDHS]){0,52}$/;

const STRAINS: Record<string, Strain> = { C: 'clubs', D: 'diamonds', H: 'hearts', S: 'spades', N: 'notrump' };
const SUITS: Record<string, Suit> = { C: 'clubs', D: 'diamonds', H: 'hearts', S: 'spades' };
const RANKS = '23456789TJQKA';
const letterOf = (table: Record<string, string>, value: string): string | undefined => Object.keys(table).find((k) => table[k] === value);

export interface PlayRecord {
  readonly calls: readonly Call[];
  /** Suit and rank of each card played, in order. */
  readonly cards: readonly Pick<Card, 'suit' | 'rank'>[];
}

/** The record of some calls and cards, or null when one of them has no letter here (a game that is not Bridge). */
export function encodePlay(calls: readonly Call[], cards: readonly Pick<Card, 'suit' | 'rank'>[]): string | null {
  let out = '';
  for (const c of calls) {
    if (c.kind === 'pass') out += 'P';
    else if (c.kind === 'double') out += 'X';
    else if (c.kind === 'redouble') out += 'R';
    else {
      const strain = letterOf(STRAINS, c.strain);
      if (strain === undefined || c.misere !== undefined || c.direction !== undefined) return null;
      out += `${c.level}${strain}`;
    }
  }
  out += '|';
  for (const c of cards) {
    const suit = letterOf(SUITS, c.suit);
    const rank = RANKS[c.rank - 2];
    if (suit === undefined || rank === undefined) return null;
    out += rank + suit;
  }
  return PLAY_RE.test(out) ? out : null;
}

/** Read a record back. Null when it is not one. */
export function decodePlay(text: string): PlayRecord | null {
  if (!PLAY_RE.test(text)) return null;
  const [auction = '', play = ''] = text.split('|');
  const calls: Call[] = [];
  for (let i = 0; i < auction.length; i++) {
    const ch = auction[i]!;
    if (ch === 'P') calls.push({ kind: 'pass' });
    else if (ch === 'X') calls.push({ kind: 'double' });
    else if (ch === 'R') calls.push({ kind: 'redouble' });
    else calls.push({ kind: 'bid', level: Number(ch) as Level, strain: STRAINS[auction[++i]!]! });
  }
  const cards: Pick<Card, 'suit' | 'rank'>[] = [];
  for (let i = 0; i < play.length; i += 2) cards.push({ rank: (RANKS.indexOf(play[i]!) + 2) as Rank, suit: SUITS[play[i + 1]!]! });
  return { calls, cards };
}
