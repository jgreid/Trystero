// Euchre (ROADMAP 6): the partnership game the card-ranking seam was built
// for. 24 cards (9–A), five each, partnerships (0,2) vs (1,3); the top card
// of the kitty is turned up and trump is made in the engine's
// `trumpSelection` phase (modules/trumpSelection.ts): order it up or pass
// round the table, then name any other suit or pass — the dealer must name
// ("stick the dealer"; `applyMove` has no PRNG, so a redeal is not
// expressible). The right bower (jack of trump) is the highest trump, the
// left bower (jack of the same colour) the second and it COUNTS AS TRUMP for
// following: `ranking` (modules/bowers.ts) is what the engine, the follow-suit
// rule and the bots read. Makers score 1 for three or four tricks, 2 for a
// march; euchred, the defenders score 2. First team to 10.
//
// Going alone (4.7): whoever makes trump may say `alone` with the call. Their
// partner's cards are set aside unseen and that seat sits out (`seatsInPlay`,
// as a Five Hundred misère's partner does); all five tricks alone score 4.
// When the dealer's partner orders up alone the turned card stays where it is.
//
// Not in v1: the farmer's hand, and bot chatter for the calls.

import type { GameDef, SeatIndex } from '../core/types.js';
import { CROSS_TABLE } from '../core/types.js';
import type { DeckConfig } from '../modules/deck.js';
import { intersectLegalMoves, mustFollowLeadWith } from '../modules/legalMoves.js';
import { leftOfDealer } from '../modules/firstLeader.js';
import { BOWER_RANKING } from '../modules/bowers.js';
import { composeScoring, euchrePayoff } from '../modules/scoring.js';
import { trumpSelectionPhaseFor } from '../modules/trumpSelection.js';

/** Nine to ace in the four suits: 24 cards. */
export const EUCHRE_24: DeckConfig = { rankRange: [9, 14] };

const HAND_SIZE = 5;

/** House rule id: in round 1 the dealer's partner may only pass. */
export const DEALERS_PARTNER_PASSES = 'dealersPartnerPasses';

export const euchre: GameDef = {
  id: 'euchre',
  name: 'Euchre',
  short: 'EU',

  deck: EUCHRE_24,
  handSize: () => HAND_SIZE,

  phaseSequence: ['trumpSelection', 'playing', 'scoring'],
  partnerships: CROSS_TABLE,
  ranking: BOWER_RANKING,

  // The deal leaves four cards; the first of them is turned up for the
  // selection round. It is public (`flippedCard`) and out of every hand until
  // an order-up puts it in the dealer's; `flippedCardHolder` is stamped then.
  houseRules: [
    {
      id: DEALERS_PARTNER_PASSES,
      label: 'Dealer’s partner can’t order up',
      description:
        'In the first round the dealer’s partner may only pass, so the dealer’s side cannot pick up the turned card on the partner’s say-so. It trims the dealing side’s edge.',
      default: false,
    },
  ],

  initialHandState: ({ deck, dealer, handSize, houseRules }) => {
    const turned = deck[handSize * 4];
    if (!turned) throw new Error('euchre: no card to turn up');
    return {
      trump: { suit: null, ineligible: null, flippedCard: turned },
      breakStatus: {},
      bids: [null, null, null, null],
      phase: trumpSelectionPhaseFor(dealer as SeatIndex, { partnerPasses: houseRules[DEALERS_PARTNER_PASSES] === true, loners: true }),
    };
  },

  legalMoves: intersectLegalMoves(mustFollowLeadWith(BOWER_RANKING)),

  onCardPlayed: (ctx) => ({ trump: ctx.trump, breakStatus: ctx.breakStatus }),

  firstLeader: leftOfDealer,

  scoring: composeScoring([euchrePayoff]),

  defaultTargetScore: 10,
  targetScorePresets: [5, 10, 15],
  lowScoreWins: false,

  botHints: {
    // Per-hand scores are 0, 1 or 2 for every seat (the losing team scores 0),
    // so the span is 2 and nothing is negative.
    mctsRewardScale: 2,
    negativeScoreShift: 0,
    // trickMaximize with the partner-trust gate (partnerships are declared);
    // there are no per-seat bids, so the team-aware bidding never fires.
    tacticianStyle: 'trickMaximize',
    recommended: 'forecaster',
  },

};
