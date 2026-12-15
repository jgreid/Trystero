// Five Hundred: Euchre's bigger sibling, with an auction. 43 cards (five to
// ace, the red fours and the joker), ten each and three in the kitty;
// partnerships (0,2) vs (1,3). From the dealer's left each player bids a
// number of tricks, 6 to 10, in a strain (spades < clubs < diamonds < hearts
// < no-trumps) or passes, and a pass is final (modules/fiveHundred.ts). The
// highest bidder takes the kitty, discards three (the engine's kitty exchange,
// a discard-only `trumpSelection`), and leads. The joker is the highest trump,
// then the right and left bowers (modules/bowers.ts); in no-trumps the joker
// wins any trick it is played to, and may be played only when void in the
// suit led.
//
// Avondale scoring: 6♠ is worth 40, each strain up 20 more, each trick up 100
// more (10NT = 520). The contracting side scores its bid when it makes it
// (250 instead for all ten tricks on a smaller bid) and loses it when it
// fails; the defenders score 10 for every trick they take either way. A side
// wins only by making a bid that takes it to the target (500): the
// defenders' trick points stop at 490. A side at −500 loses.
//
// Misère (canonical-rules pass 2026-12-07): a bid to lose every trick at
// no-trumps, alone; the partner's cards are set aside and that seat sits the
// hand out. 250, above every seven and below every eight, and only after a
// bid of seven. Open misère (500, between 10♦ and 10♥, any time) turns the
// bidder's hand face up after the first trick. The defenders score nothing.
// At no-trumps the joker's leader names the suit to follow, one not led
// before (`namedLead`); in a misère a player void in the suit led must play it.
//
// Not here: a passed-out hand scores nothing rather than being redealt
// (`applyMove` has no PRNG), and the contractor naming the joker's suit
// before the first lead.

import type { GameDef, SeatIndex } from '../core/types.js';
import { intersectLegalMoves, mustFollowLeadWith } from '../modules/legalMoves.js';
import { composeScoring } from '../modules/scoring.js';
import {
  FIVE_HUNDRED_43,
  FIVE_HUNDRED_AUCTION,
  FIVE_HUNDRED_HAND_SIZE,
  FIVE_HUNDRED_PARTNERS,
  FIVE_HUNDRED_RANKING,
  FIVE_HUNDRED_REWARD_SCALE,
  FIVE_HUNDRED_REWARD_SHIFT,
  KITTY_SIZE,
  fiveHundredFinalize,
  fiveHundredNamedLead,
  jokerAtNoTrumps,
  fiveHundredScoring,
  fiveHundredSeatReward,
} from '../modules/fiveHundred.js';

export const fiveHundred: GameDef = {
  id: 'fiveHundred',
  name: 'Five Hundred',
  short: '500',

  deck: FIVE_HUNDRED_43,
  handSize: () => FIVE_HUNDRED_HAND_SIZE,

  phaseSequence: ['auction', 'trumpSelection', 'playing', 'scoring'],
  auction: FIVE_HUNDRED_AUCTION,
  partnerships: FIVE_HUNDRED_PARTNERS,
  ranking: FIVE_HUNDRED_RANKING,

  // The three cards left after the deal are the kitty: server-only until the
  // declarer takes them when the auction closes.
  initialHandState: ({ deck, dealer, dealt, scores, targetScore }) => {
    const kitty = deck.slice(dealt, dealt + KITTY_SIZE);
    if (kitty.length !== KITTY_SIZE) throw new Error('fiveHundred: no kitty');
    return {
      trump: { suit: null, ineligible: null },
      breakStatus: {},
      bids: [null, null, null, null],
      phase: {
        kind: 'auction',
        toCall: FIVE_HUNDRED_AUCTION.firstCaller({ dealer: dealer as SeatIndex }),
        calls: [],
        standingBid: null,
        doubling: 'none',
        consecutivePasses: 0,
      },
      kitty,
      // The match scores, for the bots: a bid that goes out, or stops the other side going out.
      standing: { scores, target: targetScore },
    };
  },

  legalMoves: intersectLegalMoves(mustFollowLeadWith(FIVE_HUNDRED_RANKING), jokerAtNoTrumps),
  namedLead: fiveHundredNamedLead,

  onCardPlayed: (ctx) => ({ trump: ctx.trump, breakStatus: ctx.breakStatus }),

  // The declarer leads.
  firstLeader: ({ contract, dealer }) => contract?.declarer ?? (((dealer + 1) % 4) as SeatIndex),

  scoring: composeScoring([fiveHundredScoring]),
  finalizeMatch: fiveHundredFinalize,

  defaultTargetScore: 500,
  targetScorePresets: [250, 500, 1000],
  lowScoreWins: false,

  botHints: {
    // seatReward is the side's score minus the other side's: −620 … +520 from
    // either seat's view, so the span is 1240 and the shift 620.
    mctsRewardScale: FIVE_HUNDRED_REWARD_SCALE,
    negativeScoreShift: FIVE_HUNDRED_REWARD_SHIFT,
    seatReward: fiveHundredSeatReward,
    tacticianStyle: 'trickMaximize',
    recommended: 'forecaster',
    auctionStyle: 'fiveHundred',
  },

};
