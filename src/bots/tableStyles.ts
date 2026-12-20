// Which bidding style each seat at a table plays (`BiddingAgreements.styles`).
//
// A regular's temperament comes from its name (temperament.ts), so the same
// name bids the same way at every table: a bold regular is a Dasher, a
// cautious one an Anchor, an even one Standard (bridgePersona.ts). Nothing on
// the seat says which (Jeff, 2026-12-12: temperament is discovered by play),
// but a bidding style moves ranges, and Bridge's ranges are disclosed: the
// auction's explanations and the seat's bid card state them.
//
// Only a bot whose partner is also a bot has a style. A bot that partners a
// person plays Standard, so the person's partnership bids the system they
// chose and nothing else. Every driver (the local table, the server's bots,
// a remote screen) derives the styles here from what all of them can see,
// the seats' names and which seats are bots, so they agree without a wire field.

import type { BiddingStyleId, Partnerships, SeatIndex } from '../core/types.js';
import { temperamentOf } from './temperament.js';

/** The style a regular of this name bids in: its nerve, read as a bidding style. */
export function styleOfName(name: string): BiddingStyleId {
  const nerve = temperamentOf(name).nerve ?? 0;
  return nerve > 0 ? 'dasher' : nerve < 0 ? 'anchor' : 'standard';
}

/**
 * Each seat's style at a partnership table, or undefined when every seat
 * plays Standard (no partnerships, no bot pair, no names). `names[seat]` is
 * the seat's display name; `isBot(seat)` whether a bot plays it.
 */
export function tableStyles(
  names: readonly (string | null | undefined)[] | null | undefined,
  isBot: (seat: SeatIndex) => boolean,
  partnerships: Partnerships | undefined,
): readonly BiddingStyleId[] | undefined {
  if (!names || !partnerships) return undefined;
  const styles: BiddingStyleId[] = ['standard', 'standard', 'standard', 'standard'];
  let any = false;
  for (const pair of partnerships) {
    if (!isBot(pair[0]) || !isBot(pair[1])) continue;
    for (const seat of pair) {
      const name = names[seat];
      if (typeof name !== 'string' || name === '') continue;
      styles[seat] = styleOfName(name);
      if (styles[seat] !== 'standard') any = true;
    }
  }
  return any ? styles : undefined;
}
