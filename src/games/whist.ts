// Whist. Dealer's last-dealt card flipped: its suit is trump. No bidding,
// no passing. Score = tricks won. First to 30 cumulative tricks.

import type { GameDef, HandPhase } from '../core/types.js';
import { STANDARD_52 } from '../modules/deck.js';
import { intersectLegalMoves, mustFollowLead } from '../modules/legalMoves.js';
import { leftOfDealer } from '../modules/firstLeader.js';
import { composeScoring, trickCount } from '../modules/scoring.js';

const startInTrick: HandPhase = {
  kind: 'playing',
  trick: { leadSuit: null, plays: [] },
  currentPlayer: 0,
  tricksPlayed: 0,
};

export const whist: GameDef = {
  id: 'whist',
  name: 'Whist',
  short: 'Whist',

  deck: STANDARD_52,
  handSize: () => 13,
  handsPerSeat: 4,

  phaseSequence: ['playing', 'scoring'],

  initialHandState: ({ hands, dealer }) => {
    // Dealer's last-dealt card is the flipped indicator. In a left-to-right
    // round-robin deal, dealer's last card is the last entry in their hand.
    const dealerHand = hands[dealer];
    if (!dealerHand || dealerHand.length === 0) throw new Error('whist: dealer has no hand');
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

  defaultTargetScore: 30,
  targetScorePresets: [15, 30, 50],
  lowScoreWins: false,

  botHints: {
    mctsRewardScale: 13,
    negativeScoreShift: 0,
    tacticianStyle: 'trickMaximize',
  },

  rulesText:
    "Trump is the dealer's last card, flipped at deal. Each player wins as many tricks as possible. Score = tricks won. First to 30 cumulative tricks wins.",
};
