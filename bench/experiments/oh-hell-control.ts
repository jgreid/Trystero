// A rule experiment (src/sim/experiment.ts, `npm run experiment -- oh-hell-control`):
// a control. Oh Hell is the classic nearest to Under the Rose (seven cards,
// a turned trump, a bid to hit exactly), and its dealer's rule ("the bids
// may not add up to the tricks", so somebody must miss) is a rule whose
// point every table knows. Taking it away should let more bids be made,
// the dealer's most of all, and it acts through the bidding, which these
// bots search instead of reading off a table. If the experiment cannot see
// that here, it cannot be trusted on a new exact-bid game.
//
// Played at seven cards every hand, the size Under the Rose is played at.

import { forecasterBot, tacticianBot } from '../../src/bots/index.js';
import { ohHell } from '../../src/games/index.js';
import { withHouseRules } from '../../src/sim/runner.js';
import type { ExperimentSpec } from '../../src/sim/experiment.js';
import type { HandState, SeatIndex } from '../../src/core/types.js';

const SEATS = [0, 1, 2, 3] as const;
const took = (state: HandState, seat: SeatIndex): number => state.completedTricks.filter((t) => t.winner === seat).length;
const made = (state: HandState, seat: SeatIndex): boolean => state.bids[seat] === took(state, seat);

const spec: ExperimentSpec = {
  id: 'oh-hell-control',
  game: withHouseRules(ohHell, { sevenEveryHand: true }),
  hunch: 'Control: without the dealer’s rule more bids are made, the dealer’s most of all.',
  variants: [
    { id: 'shipped', label: 'As shipped (bids may not add up)' },
    { id: 'free', label: 'The dealer may bid anything', apply: (base) => ({ ...base, bidding: { ...base.bidding!, hookRule: false } }), movesBids: true },
  ],
  tables: [
    { id: 'experts', label: 'Four Experts (Forecaster)', field: () => forecasterBot },
    { id: 'standard', label: 'Four Standard bots (Tactician)', field: () => tacticianBot },
  ],
  probes: [
    {
      id: 'made',
      label: 'Bids made',
      percent: true,
      measure: (_def, state) => (state.phase.kind === 'scoring' ? { num: SEATS.filter((s) => made(state, s)).length, den: 4 } : undefined),
    },
    {
      id: 'dealerMade',
      label: 'Dealer’s bid made',
      percent: true,
      measure: (_def, state) => (state.phase.kind === 'scoring' ? Number(made(state, state.dealer)) : undefined),
    },
    {
      id: 'allMade',
      label: 'Hands where every bid is made',
      percent: true,
      measure: (_def, state) => (state.phase.kind === 'scoring' ? Number(SEATS.every((s) => made(state, s))) : undefined),
    },
    {
      id: 'bid',
      label: 'Tricks bid for, of 7',
      measure: (_def, state) => (state.phase.kind === 'scoring' ? SEATS.reduce<number>((n, s) => n + (state.bids[s] ?? 0), 0) : undefined),
    },
  ],
  hopes: [
    { probe: 'made', want: 'up' },
    { probe: 'dealerMade', want: 'up' },
  ],
};

export default spec;
