// A rule experiment (src/sim/experiment.ts, `npm run experiment -- euchre-dealers-partner`):
// does "dealer's partner can't order up" trim the dealing side's edge?
//
// The fast example: the Tactician plays a hand of Euchre in a few
// milliseconds, so the whole run is seconds. It has no habits to settle (the
// order-up thresholds are fixed numbers in the bot), so its findings are for
// the bots as shipped and the report cannot say more than that.

import { forecasterBot, tacticianBot } from '../../src/bots/index.js';
import { euchre } from '../../src/games/index.js';
import { handCredit } from '../../src/sim/lab.js';
import { withHouseRules } from '../../src/sim/runner.js';
import type { ExperimentSpec } from '../../src/sim/experiment.js';

const spec: ExperimentSpec = {
  id: 'euchre-dealers-partner',
  game: euchre,
  hunch: 'Barring the dealer’s partner from ordering up takes a few points off the dealing side’s share of hands without making hands duller.',
  variants: [
    { id: 'shipped', label: 'As shipped' },
    { id: 'partnerPasses', label: 'Dealer’s partner can’t order up', apply: (base) => withHouseRules(base, { dealersPartnerPasses: true }) },
  ],
  tables: [
    { id: 'tacticians', label: 'Four Standard bots (Tactician)', field: () => tacticianBot },
    { id: 'expert', label: 'An Expert pair (Forecaster) against a Standard pair', field: () => tacticianBot, hero: () => forecasterBot },
  ],
  probes: [
    {
      id: 'dealerSide',
      label: 'Hands won by the dealer’s side',
      percent: true,
      measure: (def, state) => {
        const credit = handCredit(def, state);
        return credit[state.dealer]! + credit[(state.dealer + 2) % 4]!;
      },
    },
    {
      id: 'swing',
      label: 'Points between the sides a hand',
      measure: (_def, state) => {
        if (state.phase.kind !== 'scoring') return undefined;
        const s = state.phase.result.handScores;
        return Math.abs(s[0] - s[1]);
      },
    },
  ],
  hopes: [
    { probe: 'dealerSide', want: 'down' },
    { probe: 'swing', want: 'unchanged' },
  ],
};

export default spec;
