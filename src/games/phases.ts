// Shared hand-phase constructors reused across game defs.
//
// These factor out shapes that were previously copy-pasted verbatim into each
// game def: the fresh trick-play phase, the fresh bidding phase, and the
// "flip the dealer's last card for trump" initial state (Whist family). The
// engine treats state as immutable, so sharing a constant phase reference is
// safe — the same object was already reused across every deal of a single game.

import type { DealContext, HandPhase, InitialHandState, SeatIndex } from '../core/types.js';

/** A freshly-opened trick-play phase: seat 0 on lead, nothing played yet. */
export const freshPlayingPhase: HandPhase = {
  kind: 'playing',
  trick: { leadSuit: null, plays: [] },
  currentPlayer: 0,
  tricksPlayed: 0,
};

/** A freshly-opened bidding phase with the given first bidder. */
export const biddingPhaseFor = (firstBidder: SeatIndex): HandPhase => ({
  kind: 'bidding',
  bidder: firstBidder,
  bids: [null, null, null, null],
  hookForbidden: null,
});

/**
 * Whist-family initial state: the dealer's last-dealt card is flipped and its
 * suit becomes trump. In a left-to-right round-robin deal, that card is the
 * last entry in the dealer's hand. The dealer is stamped as the card's
 * `flippedCardHolder` (public: everyone saw it dealt), which is what lets a
 * wire-fed bot's determinization seat it. `gameId` is only used for the error
 * message.
 */
export const flippedTrumpInitial =
  (gameId: string) =>
  ({ hands, dealer }: DealContext): InitialHandState => {
    const dealerHand = hands[dealer];
    if (!dealerHand || dealerHand.length === 0) throw new Error(`${gameId}: dealer has no hand`);
    const flipped = dealerHand[dealerHand.length - 1]!;
    return {
      trump: { suit: flipped.suit, ineligible: null, flippedCard: flipped, flippedCardHolder: dealer },
      breakStatus: {},
      bids: [null, null, null, null],
      phase: freshPlayingPhase,
    };
  };
