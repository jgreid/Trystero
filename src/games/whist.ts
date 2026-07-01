// Whist. Dealer's last-dealt card flipped: its suit is trump. No bidding,
// no passing. Score = tricks won. First to 30 cumulative tricks.

import type { GameDef } from '../core/types.js';
import { STANDARD_52 } from '../modules/deck.js';
import { intersectLegalMoves, mustFollowLead } from '../modules/legalMoves.js';
import { leftOfDealer } from '../modules/firstLeader.js';
import { composeScoring, trickCount } from '../modules/scoring.js';
import { flippedTrumpInitial } from './phases.js';

export const whist: GameDef = {
  id: 'whist',
  name: 'Whist',
  short: 'Whist',

  deck: STANDARD_52,
  handSize: () => 13,

  phaseSequence: ['playing', 'scoring'],

  initialHandState: flippedTrumpInitial('whist'),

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
  },

  rulesText:
    "Trump is the dealer's last card, flipped at deal. Each player wins as many tricks as possible. Score = tricks won. First to 30 cumulative tricks wins.",
};
