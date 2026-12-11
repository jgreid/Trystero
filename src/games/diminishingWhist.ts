// Diminishing Whist.
//
// Variable hand size: hand 1 dealt 7 cards each, hand 2 dealt 6, ..., hand 7
// dealt 1. After hand 7, the match restarts at 7 cards (so the deal cycles
// 7→6→5→4→3→2→1→7→6→…). Trump is turned from the stock (house rule: the
// dealer's last card, as in Whist). Score = tricks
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

import type { DealContext, GameDef, InitialHandState } from '../core/types.js';
import { STANDARD_52 } from '../modules/deck.js';
import { intersectLegalMoves, mustFollowLead } from '../modules/legalMoves.js';
import { leftOfDealer } from '../modules/firstLeader.js';
import { composeScoring, trickCount } from '../modules/scoring.js';
import { flippedTrumpInitial, freshPlayingPhase } from './phases.js';

const MAX_HAND_SIZE = 7;

/** House rule id: trump is the dealer's own last card (the Whist rule), not turned from the stock. */
export const DEALER_KEEPS_TRUMP = 'dealerKeepsTrump';

const dealerTrump = flippedTrumpInitial('diminishingWhist');

function stockTrump({ deck, dealt }: DealContext): InitialHandState {
  const turned = deck[dealt];
  if (!turned) throw new Error('diminishingWhist: no card left to turn for trump');
  return {
    trump: { suit: turned.suit, ineligible: null, flippedCard: turned },
    breakStatus: {},
    bids: [null, null, null, null],
    phase: freshPlayingPhase,
  };
}
/** Hand 1 → 7 cards, hand 2 → 6, …, hand 7 → 1, hand 8 → 7, repeating. */
const diminishingHandSize = (handNumber: number): number => {
  const idx = ((handNumber - 1) % MAX_HAND_SIZE);
  return MAX_HAND_SIZE - idx;
};

export const diminishingWhist: GameDef = {
  id: 'diminishingWhist',
  name: 'Diminishing Whist',
  short: 'DW',

  deck: STANDARD_52,
  handSize: diminishingHandSize,

  phaseSequence: ['playing', 'scoring'],

  houseRules: [
    {
      id: DEALER_KEEPS_TRUMP,
      label: 'Dealer keeps the trump card',
      description:
        'Trump is the dealer’s own last card, as in Whist, instead of a card turned from the stock. In short hands that card is often the winning trick, so the dealer wins far more than a fair share.',
      default: false,
    },
  ],

  // Trump is turned from the undealt stock (nobody holds it), unless the
  // table keeps the Whist rule: the dealer's last card, which the dealer
  // keeps. Balance pass 2026-12-05: under the Whist rule the dealer won 44.5 %
  // of hands (fair share 25 %): in a one- to three-card hand a guaranteed
  // trump is most of a trick.
  initialHandState: (ctx) =>
    ctx.houseRules[DEALER_KEEPS_TRUMP] === true ? dealerTrump(ctx) : stockTrump(ctx),

  legalMoves: intersectLegalMoves(mustFollowLead),
  onCardPlayed: (ctx) => ({ trump: ctx.trump, breakStatus: ctx.breakStatus }),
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
    recommended: 'forecaster',
  },

  rulesText:
    "Hand 1 dealt 7 cards each, hand 2 dealt 6, …, hand 7 dealt 1, then repeat at 7. Trump is the top card of the undealt stock, turned face up (house rule: the dealer's own last card, as in Whist). Score = tricks won, cumulative. First to 14 tricks wins.",
};
