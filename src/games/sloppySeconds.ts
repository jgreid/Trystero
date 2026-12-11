// Sloppy Seconds — the reference game.
//
// 52-card deck. 13 tricks. No bidding, no passing. Trump emerges mid-hand from
// the *second* off-suit play (the first off-suit play "breaks" a suit, marking
// it ineligible; the second off-suit play sets the surviving off-suit as trump).
// Score: in each suit, only the seat with the SECOND-most card-points credits
// (and they credit their actual point total; aces count 1, not 14 — see
// cardPoints). A 5-point minimum floor is then applied — a seat scoring under 5
// is raised to 5, a blank hand included, as the published rules have it
// (canonical-rules pass 2026-12-07); the raw total is preserved. The house rule
// `blankScoresNothing` keeps a blank hand at 0, this game's rule before.

import type { GameDef, OnCardPlayedContext, OnCardPlayedResult } from '../core/types.js';
import { STANDARD_52 } from '../modules/deck.js';
import { intersectLegalMoves, mustFollowLead } from '../modules/legalMoves.js';
import { leftOfDealer } from '../modules/firstLeader.js';
import { composeScoring, minimumFloor, secondPlaceSuitPoints, SS_BLANK_SCORES_NOTHING } from '../modules/scoring.js';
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

  scoring: composeScoring([secondPlaceSuitPoints, minimumFloor(HAND_FLOOR, SS_BLANK_SCORES_NOTHING)]),

  houseRules: [
    {
      id: SS_BLANK_SCORES_NOTHING,
      label: 'A blank hand scores nothing',
      description:
        'A hand that scores no points stays at 0; only scores of 1 to 4 are raised to 5. The published rule gives every hand at least 5.',
      default: false,
    },
  ],

  defaultTargetScore: 300,
  targetScorePresets: [100, 200, 300, 364],
  lowScoreWins: false,

  botHints: {
    mctsRewardScale: 30,
    negativeScoreShift: 0,
    tacticianStyle: 'suitPointsSecond',
    recommended: 'forecaster',
  },

  rulesText:
    'Score the second-most card-points in each suit — ranked by distinct total, so if seats tie at that second-highest value they all credit it (aces count 1, not their face 14). Trump emerges mid-hand from the second suit broken (the first off-suit play marks a suit ineligible; the second sets trump). Every hand scores at least 5: anything less, a blank hand included, is raised to 5. First to 300 wins.',
};
