// Sloppy Seconds — the reference game.
//
// 52-card deck. 13 tricks. No bidding, no passing. Trump emerges mid-hand from
// the *second* off-suit play (the first off-suit play "breaks" a suit, marking
// it ineligible; the second off-suit play sets the surviving off-suit as trump).
// Score: in each suit, only the seat with the SECOND-most card-points credits
// (and they credit their actual point total; aces count 1, not 14 — see
// cardPoints). A 5-point minimum floor is then ALWAYS applied — a seat scoring
// 1–4 is raised to 5, a seat scoring 0 stays 0, and the raw total is preserved.
// (The v3.0 spec made the floor a toggle; here composeScoring hard-wires
// minimumFloor(5), so it is not optional.)

import type { GameDef, OnCardPlayedContext, OnCardPlayedResult } from '../core/types.js';
import { STANDARD_52 } from '../modules/deck.js';
import { intersectLegalMoves, mustFollowLead } from '../modules/legalMoves.js';
import { leftOfDealer } from '../modules/firstLeader.js';
import { composeScoring, minimumFloor, secondPlaceSuitPoints } from '../modules/scoring.js';
import { freshPlayingPhase } from './phases.js';

const HAND_FLOOR = 5;

const ssOnCardPlayed = (ctx: OnCardPlayedContext): OnCardPlayedResult => {
  // Emergent trump: first off-suit play marks ineligible; second off-suit sets trump.
  if (ctx.plays.length <= 1 || ctx.card.suit === ctx.leadSuit) {
    return { trump: ctx.trump, breakStatus: ctx.breakStatus };
  }
  const brokenSuit = ctx.card.suit;
  const pos = `h${ctx.handNumber}t${ctx.plays.length}`;
  if (ctx.breakStatus.firstBrokenAt == null) {
    return {
      trump: { ...ctx.trump, ineligible: brokenSuit },
      breakStatus: { ...ctx.breakStatus, firstBrokenAt: pos },
    };
  }
  if (ctx.breakStatus.secondBrokenAt == null && brokenSuit !== ctx.trump.ineligible) {
    return {
      trump: { ...ctx.trump, suit: brokenSuit },
      breakStatus: { ...ctx.breakStatus, secondBrokenAt: pos },
    };
  }
  return { trump: ctx.trump, breakStatus: ctx.breakStatus };
};

export const sloppySeconds: GameDef = {
  id: 'sloppySeconds',
  name: 'Sloppy Seconds',
  short: 'SS',

  deck: STANDARD_52,
  handSize: () => 13,

  phaseSequence: ['playing', 'scoring'],

  initialHandState: () => ({
    trump: { suit: null, ineligible: null },
    breakStatus: { firstBrokenAt: null, secondBrokenAt: null },
    bids: [null, null, null, null],
    phase: freshPlayingPhase,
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
    'Score the second-most card-points in each suit — ranked by distinct total, so if seats tie at that second-highest value they all credit it (aces count 1, not their face 14). Trump emerges mid-hand from the second suit broken (the first off-suit play marks a suit ineligible; the second sets trump). Every scoring hand is floored to a 5-point minimum. First to 300 wins.',
};
