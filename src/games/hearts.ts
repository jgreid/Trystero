// Hearts. 13 cards each. No trump. Before each hand (except every 4th), all
// players simultaneously pass 3 cards in rotation: left, right, across, hold.
// Holder of 2♣ leads first trick. Hearts can't be led until broken, and no point
// cards (hearts or Q♠) may be played on the first trick. Each heart = 1 point,
// Q♠ = 13. Shoot the moon: take all 26 → opponents each get 26, or 26 comes off
// the shooter's own score when adding would end the match against them
// (modules/scoring.ts heartsMoonChoice). First to 100 LOSES — lowest score wins.
// House rule: the jack of diamonds is worth −10 (Omnibus Hearts).

import type { GameDef, HandPhase, PassDirection, PassingProtocol } from '../core/types.js';
import { STANDARD_52 } from '../modules/deck.js';
import {
  intersectLegalMoves,
  mustFollowLead,
  mustLeadTwoOfClubsFirstTrick,
  cannotLeadHeartsUntilBroken,
  noPointsOnFirstTrick,
} from '../modules/legalMoves.js';
import { holderOfTwoOfClubs } from '../modules/firstLeader.js';
import { composeScoring, heartsMoonChoice, heartsPoints, HEARTS_JACK_OF_DIAMONDS } from '../modules/scoring.js';
import { freshPlayingPhase } from './phases.js';

const heartsPassing: PassingProtocol = {
  passSize: 3,
  direction: (handNumber) => {
    // 1-indexed: L, R, A, hold, L, R, A, hold, ...
    const idx = (handNumber - 1) % 4;
    return (['left', 'right', 'across', 'none'] as const)[idx]!;
  },
};

const passingPhase = (direction: PassDirection): HandPhase => ({
  kind: 'passing',
  pass: { direction, selections: [null, null, null, null] },
});

export const hearts: GameDef = {
  id: 'hearts',
  name: 'Hearts',
  short: 'Hearts',

  deck: STANDARD_52,
  handSize: () => 13,

  phaseSequence: ['passing', 'playing', 'scoring'],
  passing: heartsPassing,

  initialHandState: ({ handNumber }) => {
    const direction = heartsPassing.direction(handNumber);
    return {
      trump: { suit: null, ineligible: null },
      breakStatus: { heartsBroken: false },
      bids: [null, null, null, null],
      phase: direction === 'none' ? freshPlayingPhase : passingPhase(direction),
    };
  },

  legalMoves: intersectLegalMoves(
    mustLeadTwoOfClubsFirstTrick,
    mustFollowLead,
    cannotLeadHeartsUntilBroken,
    noPointsOnFirstTrick,
  ),

  onCardPlayed: (ctx) => {
    // Hearts becomes "broken" the moment a heart is played to any trick —
    // whether discarded off-suit or led (a heart may only be led once hearts are
    // already broken or the hand is hearts-only, and either way that play breaks
    // them, so subsequent seats are no longer barred from leading hearts).
    if (
      !ctx.breakStatus.heartsBroken &&
      ctx.card.suit === 'hearts'
    ) {
      return {
        trump: ctx.trump,
        breakStatus: { ...ctx.breakStatus, heartsBroken: true },
      };
    }
    return { trump: ctx.trump, breakStatus: ctx.breakStatus };
  },

  firstLeader: holderOfTwoOfClubs,

  scoring: composeScoring([heartsPoints]),
  finalizeMatch: heartsMoonChoice,

  houseRules: [
    {
      id: HEARTS_JACK_OF_DIAMONDS,
      label: 'Jack of diamonds −10',
      description:
        'Omnibus Hearts: whoever takes the J♦ in a trick scores 10 points less for the hand. A moon is still the 13 hearts and the Q♠.',
      default: false,
    },
  ],

  defaultTargetScore: 100,
  targetScorePresets: [50, 100, 200],
  lowScoreWins: true,

  botHints: {
    // Hearts max points = 13 hearts + 13 (Q♠) = 26. lowScoreWins inverts:
    // reward = 26 − points_taken.
    mctsRewardScale: 26,
    negativeScoreShift: 0,
    tacticianStyle: 'pointAvoidance',
    recommended: 'forecaster',
  },

  rulesText:
    "Avoid points. Each heart = 1, Q♠ = 13. Can't lead hearts until broken (unless hearts is all you hold), and no point cards may be played on the first trick (unless that's all you hold). Player with 2♣ leads first trick. Shoot the moon: take ALL 26 and opponents each get 26 instead; if that would end the match with you behind, 26 comes off your own score instead. First to 100 LOSES. Pass 3 cards in rotation: L, R, A, hold.",
};
