// Sloppy Seconds — the reference game.
//
// 52-card deck. 13 tricks. No bidding, no passing. Trump emerges mid-hand from
// the *second* off-suit play (the first off-suit play "breaks" a suit, marking
// it ineligible; the second off-suit play sets the surviving off-suit as trump).
// Score: in each suit, only the seat with the SECOND-most card-points credits
// (and they credit their actual point total). Optional minimum floor.

import type { GameDef, HandPhase, OnCardPlayedContext, OnCardPlayedResult } from '../core/types.js';
import { STANDARD_52 } from '../modules/deck.js';
import { intersectLegalMoves, mustFollowLead } from '../modules/legalMoves.js';
import { leftOfDealer } from '../modules/firstLeader.js';
import { composeScoring, minimumFloor, secondPlaceSuitPoints } from '../modules/scoring.js';

const HAND_FLOOR = 5;

const startInTrick: HandPhase = {
  kind: 'playing',
  trick: { leadSuit: null, plays: [] },
  currentPlayer: 0,
  tricksPlayed: 0,
};

const ssOnCardPlayed = (ctx: OnCardPlayedContext): OnCardPlayedResult => {
  // Emergent trump: first off-suit play marks ineligible; second off-suit sets trump.
  if (ctx.plays.length <= 1 || ctx.card.suit === ctx.leadSuit) {
    return { trump: ctx.trump, breakStatus: ctx.breakStatus, trumpJustSet: false };
  }
  const brokenSuit = ctx.card.suit;
  const pos = `h${ctx.handNumber}t${ctx.plays.length}`;
  if (ctx.breakStatus.firstBrokenAt == null) {
    return {
      trump: { ...ctx.trump, ineligible: brokenSuit },
      breakStatus: { ...ctx.breakStatus, firstBrokenAt: pos },
      trumpJustSet: false,
    };
  }
  if (ctx.breakStatus.secondBrokenAt == null && brokenSuit !== ctx.trump.ineligible) {
    return {
      trump: { ...ctx.trump, suit: brokenSuit },
      breakStatus: { ...ctx.breakStatus, secondBrokenAt: pos },
      trumpJustSet: true,
    };
  }
  return { trump: ctx.trump, breakStatus: ctx.breakStatus, trumpJustSet: false };
};

export const sloppySeconds: GameDef = {
  id: 'sloppySeconds',
  name: 'Sloppy Seconds',
  short: 'SS',

  deck: STANDARD_52,
  handSize: () => 13,
  handsPerSeat: 4,

  phaseSequence: ['playing', 'scoring'],

  initialHandState: () => ({
    trump: { suit: null, ineligible: null },
    breakStatus: { firstBrokenAt: null, secondBrokenAt: null },
    bids: [null, null, null, null],
    phase: startInTrick,
  }),

  legalMoves: intersectLegalMoves(mustFollowLead),
  onCardPlayed: ssOnCardPlayed,
  firstLeader: leftOfDealer,

  scoring: composeScoring([secondPlaceSuitPoints, minimumFloor(HAND_FLOOR)]),

  defaultTargetScore: 300,
  targetScorePresets: [100, 200, 300, 364],
  lowScoreWins: false,

  botHints: {
    mctsRewardScale: 30,
    negativeScoreShift: 0,
    tacticianStyle: 'suitPointsSecond',
  },

  rulesText:
    'Score the second-most points in each suit. Trump emerges mid-hand from the second suit broken. First to 300 wins.',
};
