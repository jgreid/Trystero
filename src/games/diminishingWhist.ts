// Diminishing Whist.
//
// Variable hand size: hand 1 dealt 7 cards each, hand 2 dealt 6, ..., hand 7
// dealt 1. After hand 7, the match restarts at 7 cards (so the deal cycles
// 7→6→5→4→3→2→1→7→6→…). Trump per Whist (dealer's last card). Score = tricks
// won, cumulative. First to target tricks wins.
//
// The single architectural ask: `def.handSize` becomes a function of
// `handNumber` (rather than a constant). The engine threads the resolved
// hand size through `DealContext`; all bot bid/play paths read the current
// hand size from `state.hands[seat].length`.
//
// Cousin: full Knockout Whist adds seat-elimination (low trick-winner is
// "out"), which requires variable seat count — a bigger engine change.
// That's deferred; this game tests just G-1.

import type { GameDef, HandPhase } from '../core/types.js';
import { STANDARD_52 } from '../modules/deck.js';
import { intersectLegalMoves, mustFollowLead } from '../modules/legalMoves.js';
import { leftOfDealer } from '../modules/firstLeader.js';
import { composeScoring, trickCount } from '../modules/scoring.js';

const MAX_HAND_SIZE = 7;
/** Hand 1 → 7 cards, hand 2 → 6, …, hand 7 → 1, hand 8 → 7, repeating. */
const diminishingHandSize = (handNumber: number): number => {
  const idx = ((handNumber - 1) % MAX_HAND_SIZE);
  return MAX_HAND_SIZE - idx;
};

const startInTrick: HandPhase = {
  kind: 'playing',
  trick: { leadSuit: null, plays: [] },
  currentPlayer: 0,
  tricksPlayed: 0,
};

export const diminishingWhist: GameDef = {
  id: 'diminishingWhist',
  name: 'Diminishing Whist',
  short: 'DW',

  deck: STANDARD_52,
  handSize: diminishingHandSize,
  handsPerSeat: 4,

  phaseSequence: ['playing', 'scoring'],

  initialHandState: ({ hands, dealer }) => {
    const dealerHand = hands[dealer];
    if (!dealerHand || dealerHand.length === 0) {
      throw new Error('diminishingWhist: dealer has no hand');
    }
    const flipped = dealerHand[dealerHand.length - 1]!;
    return {
      trump: { suit: flipped.suit, ineligible: null, flippedCard: flipped },
      breakStatus: {},
      bids: [null, null, null, null],
      phase: startInTrick,
    };
  },

  legalMoves: intersectLegalMoves(mustFollowLead),
  onCardPlayed: (ctx) => ({ trump: ctx.trump, breakStatus: ctx.breakStatus, trumpJustSet: false }),
  firstLeader: leftOfDealer,

  scoring: composeScoring([trickCount]),

  // Total tricks across one full diminishing cycle (7+6+5+4+3+2+1 = 28).
  // A perfectly even split is 7 tricks; the target rewards a clearly
  // dominant cycle without requiring near-sweeps.
  defaultTargetScore: 14,
  targetScorePresets: [10, 14, 21],
  lowScoreWins: false,

  botHints: {
    // Tricks-only scoring; max per hand = MAX_HAND_SIZE = 7. Cumulative
    // across a match; scale is per-hand for MCTS reward normalization.
    mctsRewardScale: MAX_HAND_SIZE,
    negativeScoreShift: 0,
    tacticianStyle: 'trickMaximize',
  },

  rulesText:
    "Hand 1 dealt 7 cards each, hand 2 dealt 6, …, hand 7 dealt 1, then repeat at 7. Trump is the dealer's last card. Score = tricks won, cumulative. First to 14 tricks wins.",
};
