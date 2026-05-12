// Oh Hell. 7 cards each. Top of the undealt deck flipped for trump. Each
// player bids exact tricks; dealer bids last and is hooked (can't make the
// bids total to hand size). Hit your bid: bid × 10 + 10. Miss: 0.

import type { GameDef, HandPhase, BiddingProtocol, SeatIndex } from '../core/types.js';
import { STANDARD_52 } from '../modules/deck.js';
import { intersectLegalMoves, mustFollowLead } from '../modules/legalMoves.js';
import { leftOfDealer } from '../modules/firstLeader.js';
import { composeScoring, ohHellBidPayoff, ohHellPayoff } from '../modules/scoring.js';

const ohHellBidding: BiddingProtocol = {
  firstBidder: ({ dealer }) => (((dealer + 1) % 4) as SeatIndex),
  hookRule: true,
  maxBid: (handSize) => handSize,
  payoff: ohHellPayoff,
};

const biddingPhaseFor = (firstBidder: SeatIndex): HandPhase => ({
  kind: 'bidding',
  bidder: firstBidder,
  bids: [null, null, null, null],
  hookForbidden: null,
});

export const ohHell: GameDef = {
  id: 'ohHell',
  name: 'Oh Hell',
  short: 'OH',

  deck: STANDARD_52,
  handSize: () => 7,
  handsPerSeat: 4,

  phaseSequence: ['bidding', 'playing', 'scoring'],
  bidding: ohHellBidding,

  initialHandState: ({ deck, handSize, dealer }) => {
    // Top of undealt deck flipped for trump.
    const flipped = deck[handSize * 4];
    if (!flipped) throw new Error('ohHell: not enough cards for trump flip');
    const firstBidder = ohHellBidding.firstBidder({ dealer });
    return {
      trump: { suit: flipped.suit, ineligible: null, flippedCard: flipped },
      breakStatus: {},
      bids: [null, null, null, null],
      phase: biddingPhaseFor(firstBidder),
    };
  },

  legalMoves: intersectLegalMoves(mustFollowLead),
  onCardPlayed: (ctx) => ({ trump: ctx.trump, breakStatus: ctx.breakStatus, trumpJustSet: false }),
  firstLeader: leftOfDealer,

  scoring: composeScoring([ohHellBidPayoff]),

  defaultTargetScore: 100,
  targetScorePresets: [50, 100, 200],
  lowScoreWins: false,

  botHints: {
    // Max payoff is bid 7 hit = 7×10 + 10 = 80. Scale to a round 100 for headroom.
    mctsRewardScale: 100,
    negativeScoreShift: 0,
    tacticianStyle: 'trickMaximize',
  },

  rulesText:
    "Each player gets 7 cards. The next card off the deck is flipped — its suit is trump. Each player bids the exact number of tricks they will win. Hit: bid × 10 + 10. Miss: 0. Hook rule: dealer bids last and may not make total = hand size.",
};
