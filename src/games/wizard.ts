// Wizard. 60-card deck (52 + 4 Wizards + 4 Jesters). 7 cards each. The top of
// the undealt deck is flipped for trump: if a Wizard, dealer's longest non-
// special suit becomes trump; if a Jester, no trump. Bid exact tricks (no hook).
// Hit: 20 + 10 × bid. Miss: −10 × |took − bid|. Negative scores possible.
//
// Wizards always win the trick they're played in (the FIRST wizard if several).
// A LED wizard imposes no follow-suit obligation — everyone may play anything and
// the wizard wins outright. Jesters always lose, EXCEPT a trick of nothing but
// Jesters, which goes to the leader. Specials are *always* legal to play.

import type { GameDef, BiddingProtocol, SeatIndex } from '../core/types.js';
import { WIZARD_60 } from '../modules/deck.js';
import { intersectLegalMoves, mustFollowLeadOrSpecial } from '../modules/legalMoves.js';
import { leftOfDealer } from '../modules/firstLeader.js';
import { bidPayoffRange, composeScoring, wizardBidPayoff, wizardPayoff } from '../modules/scoring.js';
import { isSpecialCard } from '../core/types.js';
import { biddingPhaseFor } from './phases.js';

const WIZARD_HAND_SIZE = 7;
const wizardPayoffRange = bidPayoffRange(wizardPayoff, WIZARD_HAND_SIZE);

const wizardBidding: BiddingProtocol = {
  firstBidder: ({ dealer }) => (((dealer + 1) % 4) as SeatIndex),
  hookRule: false,
  maxBid: (handSize) => handSize,
  payoff: wizardPayoff,
};

export const wizard: GameDef = {
  id: 'wizard',
  name: 'Wizard',
  short: 'Wiz',

  deck: WIZARD_60,
  handSize: () => WIZARD_HAND_SIZE,

  phaseSequence: ['bidding', 'playing', 'scoring'],
  bidding: wizardBidding,

  initialHandState: ({ deck, handSize, hands, dealer }) => {
    const flipped = deck[handSize * 4];
    if (!flipped) throw new Error('wizard: not enough cards for trump flip');
    let trumpSuit: 'clubs' | 'diamonds' | 'hearts' | 'spades' | null;
    if (flipped.suit === 'wizard') {
      // Trump is chosen AUTOMATICALLY here — there is no dealer "pick" move or UI.
      // Heuristic: the dealer's longest non-special suit. Ties resolve to the
      // first such suit encountered in the dealer's hand (a stable sort keeps
      // insertion order); 'spades' is only the fallback when the dealer holds no
      // standard cards at all (all wizards/jesters).
      const counts: Record<string, number> = {};
      const dealerHand = hands[dealer] ?? [];
      for (const c of dealerHand) {
        if (!isSpecialCard(c)) counts[c.suit] = (counts[c.suit] ?? 0) + 1;
      }
      const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
      trumpSuit = (sorted[0]?.[0] as 'clubs' | 'diamonds' | 'hearts' | 'spades' | undefined) ?? 'spades';
    } else if (flipped.suit === 'jester') {
      trumpSuit = null;
    } else {
      trumpSuit = flipped.suit as 'clubs' | 'diamonds' | 'hearts' | 'spades';
    }
    const firstBidder = wizardBidding.firstBidder({ dealer });
    return {
      trump: { suit: trumpSuit, ineligible: null, flippedCard: flipped },
      breakStatus: {},
      bids: [null, null, null, null],
      phase: biddingPhaseFor(firstBidder),
    };
  },

  legalMoves: intersectLegalMoves(mustFollowLeadOrSpecial),
  onCardPlayed: (ctx) => ({ trump: ctx.trump, breakStatus: ctx.breakStatus }),
  firstLeader: leftOfDealer,

  scoring: composeScoring([wizardBidPayoff]),

  defaultTargetScore: 200,
  targetScorePresets: [100, 200, 400],
  lowScoreWins: false,

  // Wizard's hand-score range is derived from the payoff function — currently
  // [−70, +90] for handSize=7. shift = −min so the floor is 0; scale = max − min.
  // If the payoff formula changes, these update automatically.
  botHints: {
    mctsRewardScale: wizardPayoffRange.max - wizardPayoffRange.min,
    negativeScoreShift: -wizardPayoffRange.min,
    tacticianStyle: 'trickMaximize',
  },

  rulesText:
    "60-card deck (52 + 4 Wizards + 4 Jesters). 7 cards each. Top of deck flipped for trump (Wizard → the dealer's longest suit becomes trump, Jester → no trump). Bid exact tricks. Hit: 20 + 10 × bid. Miss: −10 per trick off. The first Wizard played wins the trick, and leading a Wizard frees everyone from following suit. Jesters always lose — except a trick of nothing but Jesters, which goes to the player who led.",
};
