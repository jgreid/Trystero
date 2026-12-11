// First-leader rules — which seat leads the first trick of a hand.
//
// Most games: dealer's left. Hearts: holder of the 2♣ (which after a pass
// might be anyone, including the dealer themselves). Bridge: the player to the
// left of the declarer makes the opening lead (`leftOfDeclarer`).

import type { FirstLeaderContext, SeatIndex } from '../core/types.js';
import { seatAfter } from '../core/types.js';

export type FirstLeaderRule = (ctx: FirstLeaderContext) => SeatIndex;

export const leftOfDealer: FirstLeaderRule = ({ dealer, hands }) => seatAfter(dealer, hands.length);

export const holderOfTwoOfClubs: FirstLeaderRule = ({ hands, dealer }) => {
  // The lowest club dealt: the 2♣, or the next one up at a table that plays without it.
  let best: { seat: number; rank: number } | null = null;
  hands.forEach((hand, seat) => {
    for (const c of hand) if (c.suit === 'clubs' && (best === null || c.rank < best.rank)) best = { seat, rank: c.rank };
  });
  if (best !== null) return (best as { seat: number }).seat as SeatIndex;
  // The 2♣ is always dealt in a 52-card game. Fallback is defensive.
  return leftOfDealer({ hands, dealer, contract: null });
};

/**
 * Bridge: the player to the left of the declarer makes the opening lead.
 * Requires the contract to be resolved (it always is by the time play starts).
 */
export const leftOfDeclarer: FirstLeaderRule = ({ contract, dealer, hands }) => {
  if (!contract) return leftOfDealer({ hands, dealer, contract: null });
  return (((contract.declarer + 1) % 4) as SeatIndex);
};
