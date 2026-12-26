// A rule experiment (src/sim/experiment.ts, `npm run experiment -- hearts-control`):
// a control. Hearts is a game people have loved for generations, and the
// jack of diamonds (Omnibus Hearts) is a rule change whose effect at the
// table is familiar: one more card worth fighting for, so the play changes
// and the scores of a hand spread further apart, while the moon stays what
// it was. If the experiment cannot find that, its reading of a new game's
// rules is not to be trusted either.
//
// The probes are the ones a new game's are read against: how hard a hand
// hits its worst seat, how far apart it leaves the table, how often one
// seat is hit hard, and how often a seat is hurt by a card it held itself.

import { forecasterBot, tacticianBot } from '../../src/bots/index.js';
import { hearts } from '../../src/games/index.js';
import { withHouseRules } from '../../src/sim/runner.js';
import type { ExperimentSpec } from '../../src/sim/experiment.js';
import type { HandState, SeatIndex } from '../../src/core/types.js';

/** Who played a card and who took the trick it fell to. */
const fateOf = (state: HandState, suit: string, rank: number): { readonly by: SeatIndex; readonly to: SeatIndex } | undefined => {
  for (const trick of state.completedTricks) {
    const play = trick.plays.find((p) => p.card.suit === suit && p.card.rank === rank);
    if (play) return { by: play.seat, to: trick.winner };
  }
  return undefined;
};

const spec: ExperimentSpec = {
  id: 'hearts-control',
  game: hearts,
  hunch: 'Control: the jack of diamonds changes how Hearts is played and spreads a hand’s scores, and leaves the moon alone.',
  variants: [
    { id: 'shipped', label: 'As shipped' },
    { id: 'jack', label: 'Jack of diamonds −10', apply: (base) => withHouseRules(base, { jackOfDiamonds: true }) },
  ],
  tables: [
    { id: 'experts', label: 'Four Experts (Forecaster)', field: () => forecasterBot },
    { id: 'standard', label: 'Four Standard bots (Tactician)', field: () => tacticianBot },
  ],
  probes: [
    {
      id: 'spread',
      label: 'Points between best and worst seat',
      measure: (_def, state) => {
        if (state.phase.kind !== 'scoring') return undefined;
        const s = state.phase.result.handScores.slice(0, 4);
        return Math.max(...s) - Math.min(...s);
      },
    },
    {
      id: 'hitHard',
      label: 'Hands where one seat takes 20 or more',
      percent: true,
      measure: (_def, state) => (state.phase.kind === 'scoring' ? Number(Math.max(...state.phase.result.handScores.slice(0, 4)) >= 20) : undefined),
    },
    {
      id: 'moons',
      label: 'Hands with a moon',
      percent: true,
      measure: (_def, state) => (state.phase.kind === 'scoring' ? Number(state.phase.result.shotTheMoon !== undefined) : undefined),
    },
    {
      id: 'ownQueen',
      label: 'Q♠ taken by the seat that held it',
      percent: true,
      measure: (_def, state) => {
        const q = fateOf(state, 'spades', 12);
        return q ? Number(q.by === q.to) : undefined;
      },
    },
    {
      id: 'ownJack',
      label: 'J♦ taken by the seat that held it',
      percent: true,
      measure: (_def, state) => {
        const j = fateOf(state, 'diamonds', 11);
        return j ? Number(j.by === j.to) : undefined;
      },
    },
  ],
  hopes: [
    { probe: 'spread', want: 'up' },
    { probe: 'ownJack', want: 'up' },
    { probe: 'moons', want: 'unchanged' },
  ],
};

export default spec;
