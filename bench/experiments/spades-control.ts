// A rule experiment (src/sim/experiment.ts, `npm run experiment -- spades-control`):
// a control. Spades is a game people have loved for generations, and the
// sandbag penalty is the rule every table knows the point of: without it an
// overtrick is free, so sides take every trick they can. The variant takes
// the penalty away (the match hook, and the ten points a bag the search
// bots charge themselves for it). If the experiment cannot see overtricks
// rise, its reading of a new game's rules is not to be trusted either.
//
// The probes are the ones a new game's bidding is read against: how often a
// bid is made, how much of the pack is bid for, and how often the boldest
// bid (nil) is tried and comes off.

import { forecasterBot, tacticianBot } from '../../src/bots/index.js';
import { spades } from '../../src/games/index.js';
import { SPADES_PARTNERS, spadesHandBags } from '../../src/modules/scoring.js';
import type { ExperimentSpec } from '../../src/sim/experiment.js';
import type { GameDef, HandState, SeatIndex } from '../../src/core/types.js';

/** Spades with no sandbag penalty: overtricks are a point each and nothing more. */
const noBags = (base: GameDef): GameDef => {
  const { finalizeMatch: _penalty, ...rest } = base;
  return {
    ...rest,
    botHints: {
      ...base.botHints,
      seatReward: (state: HandState, seat: SeatIndex) => {
        if (state.phase.kind !== 'scoring') return 0;
        const s = state.phase.result.handScores;
        const mine = seat % 2;
        return (s[mine] ?? 0) - (s[1 - mine] ?? 0);
      },
    },
  };
};

const took = (state: HandState, seat: SeatIndex): number => state.completedTricks.filter((t) => t.winner === seat).length;

/** Each side's contract and tricks, nil bidders left out of the contract. */
const sides = (state: HandState): readonly { readonly bid: number; readonly took: number }[] =>
  SPADES_PARTNERS.map((pair) => ({
    bid: pair.reduce<number>((n, s) => n + (state.bids[s] ?? 0), 0),
    took: pair.reduce<number>((n, s) => n + ((state.bids[s] ?? 0) > 0 ? took(state, s) : 0), 0),
  }));

const spec: ExperimentSpec = {
  id: 'spades-control',
  game: spades,
  hunch: 'Control: without the sandbag penalty, sides take more overtricks and nothing else about a hand of Spades changes much.',
  variants: [
    { id: 'shipped', label: 'As shipped' },
    { id: 'noBags', label: 'No sandbag penalty', apply: noBags },
  ],
  tables: [
    { id: 'experts', label: 'Four Experts (Forecaster)', field: () => forecasterBot },
    { id: 'standard', label: 'Four Standard bots (Tactician)', field: () => tacticianBot },
  ],
  probes: [
    {
      id: 'bags',
      label: 'Overtricks a hand',
      measure: (_def, state) => (state.phase.kind === 'scoring' ? spadesHandBags(state).reduce((a, b) => a + b, 0) : undefined),
    },
    {
      id: 'made',
      label: 'Contracts made',
      percent: true,
      measure: (_def, state) => {
        if (state.phase.kind !== 'scoring') return undefined;
        const bidding = sides(state).filter((s) => s.bid > 0);
        return { num: bidding.filter((s) => s.took >= s.bid).length, den: bidding.length };
      },
    },
    {
      id: 'bid',
      label: 'Tricks bid for, of 13',
      measure: (_def, state) => (state.phase.kind === 'scoring' ? sides(state).reduce((n, s) => n + s.bid, 0) : undefined),
    },
    {
      id: 'nils',
      label: 'Nil bids a hand',
      measure: (_def, state) => (state.phase.kind === 'scoring' ? state.bids.slice(0, 4).filter((b) => b === 0).length : undefined),
    },
    {
      id: 'nilsMade',
      label: 'Nil bids made',
      percent: true,
      measure: (_def, state) => {
        if (state.phase.kind !== 'scoring') return undefined;
        const nil = ([0, 1, 2, 3] as const).filter((s) => state.bids[s] === 0);
        return { num: nil.filter((s) => took(state, s) === 0).length, den: nil.length };
      },
    },
  ],
  hopes: [
    { probe: 'bags', want: 'up' },
    { probe: 'made', want: 'unchanged' },
  ],
};

export default spec;
