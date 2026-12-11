// Whist, and Cutthroat Whist.
//
// `whist` is the classic game (pagat.com/whist/whist.html): four players in
// two fixed partnerships, (0,2) vs (1,3); thirteen cards each; the dealer's
// last card is turned for trump. The side that takes more tricks scores one
// point for each trick over six (the "odd tricks"); the other side scores
// nothing. Game is 7 points, the American custom (5, the English "short
// whist", and 10, "long whist", are the other presets). Honours are not
// scored: many modern players leave them out, and they are pure deal luck.
//
// `cutthroatWhist` is what this table played as "Whist" until 2026-12-07:
// no partners, a point for every trick, first to 30. It stays as its own
// game (the canonical-rules review; Jeff: keep it as a renamed variant)
// because it is the plainest trick-taker on the shelf and a good first game.

import type { GameDef } from '../core/types.js';
import { CROSS_TABLE } from '../core/types.js';
import { STANDARD_52 } from '../modules/deck.js';
import { intersectLegalMoves, mustFollowLead } from '../modules/legalMoves.js';
import { leftOfDealer } from '../modules/firstLeader.js';
import { composeScoring, trickCount, whistOddTricks, whistSeatReward } from '../modules/scoring.js';
import { flippedTrumpInitial } from './phases.js';

export const whist: GameDef = {
  id: 'whist',
  name: 'Whist',
  short: 'Whist',

  deck: STANDARD_52,
  handSize: () => 13,

  phaseSequence: ['playing', 'scoring'],
  partnerships: CROSS_TABLE,

  initialHandState: flippedTrumpInitial('whist'),

  legalMoves: intersectLegalMoves(mustFollowLead),
  onCardPlayed: (ctx) => ({ trump: ctx.trump, breakStatus: ctx.breakStatus }),
  firstLeader: leftOfDealer,

  scoring: composeScoring([whistOddTricks]),

  defaultTargetScore: 7,
  targetScorePresets: [5, 7, 10],
  lowScoreWins: false,

  botHints: {
    // The search bots are paid their side's trick count (0..13), not the
    // odd-trick score: that is 0 for every result up to six tricks, which
    // leaves a losing side nothing to play for.
    mctsRewardScale: 13,
    negativeScoreShift: 0,
    seatReward: whistSeatReward,
    // trickMaximize with the partner-trust gate (partnerships are declared).
    tacticianStyle: 'trickMaximize',
    recommended: 'forecaster',
  },

  rulesText:
    'Partnership trick-taker: you and the player opposite against the other two. Thirteen cards each; the dealer’s last card is turned up and its suit is trump. The player left of the dealer leads; follow suit if you can, otherwise play anything. The highest trump wins the trick, or the highest card of the suit led. The side that takes more than six tricks scores 1 point for each trick over six; the other side scores nothing. First side to 7 points wins.',
};

export const cutthroatWhist: GameDef = {
  id: 'cutthroatWhist',
  name: 'Cutthroat Whist',
  short: 'CW',

  deck: STANDARD_52,
  handSize: () => 13,

  phaseSequence: ['playing', 'scoring'],

  initialHandState: flippedTrumpInitial('cutthroatWhist'),

  legalMoves: intersectLegalMoves(mustFollowLead),
  onCardPlayed: (ctx) => ({ trump: ctx.trump, breakStatus: ctx.breakStatus }),
  firstLeader: leftOfDealer,

  scoring: composeScoring([trickCount]),

  defaultTargetScore: 30,
  targetScorePresets: [15, 30, 50],
  lowScoreWins: false,

  botHints: {
    mctsRewardScale: 13,
    negativeScoreShift: 0,
    tacticianStyle: 'trickMaximize',
    recommended: 'forecaster',
  },

  rulesText:
    'Whist with no partners: every player for themselves. Thirteen cards each; the dealer’s last card is turned up and its suit is trump. Follow suit if you can. Each trick you win is 1 point. First to 30 wins.',
};
