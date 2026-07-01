// First-leader rules — which seat leads the first trick of a hand.
//
// Most games: dealer's left. Hearts: holder of the 2♣ (which after a pass
// might be anyone, including the dealer themselves). Bridge: the player to the
// left of the declarer makes the opening lead (`leftOfDeclarer`).

import type { FirstLeaderContext, SeatIndex } from '../core/types.js';
import { SEATS } from '../core/types.js';

export type FirstLeaderRule = (ctx: FirstLeaderContext) => SeatIndex;

export const leftOfDealer: FirstLeaderRule = ({ dealer }) =>
  (((dealer + 1) % 4) as SeatIndex);

export const holderOfTwoOfClubs: FirstLeaderRule = ({ hands, dealer }) => {
  for (const i of SEATS) {
    const hand = hands[i];
    if (hand?.some((c) => c.suit === 'clubs' && c.rank === 2)) return i;
  }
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
