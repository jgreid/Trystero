// A rule experiment (src/sim/experiment.ts, `npm run experiment -- black-maria-moon`):
// what does the "shooting the moon" house rule do to Black Maria, and is the
// answer the rule's or the bots'?
//
// The example with habits to settle. The search bots plan a moon when their
// play-outs say it gains (bots/moon.ts), and how thin a showing they act on
// is a seat's nerve. That bar was tuned in Hearts, where the moon always
// pays; under a rule that switches the moon on in another game the tuned
// nerve may be the wrong one. So the spec offers the table four nerves and
// lets the experiment find the one no lone seat can improve on under each
// rule, before the hands are counted.

import { forecasterBot, tacticianBot } from '../../src/bots/index.js';
import { withTemperament, type BotStrategy } from '../../src/bots/types.js';
import { blackMaria } from '../../src/games/index.js';
import { withHouseRules } from '../../src/sim/runner.js';
import type { ExperimentSpec, Style } from '../../src/sim/experiment.js';

const nerve = (id: string, label: string, value: number): Style => {
  const bot: BotStrategy = { ...withTemperament(forecasterBot, { nerve: value }), id: `forecaster-${id}` };
  return { id, label, bot: () => bot };
};

const spec: ExperimentSpec = {
  id: 'black-maria-moon',
  game: blackMaria,
  hunch: 'Switching the moon on gives Black Maria a comeback play without turning every strong hand into an attempt.',
  variants: [
    { id: 'shipped', label: 'As shipped (no moon)' },
    { id: 'moon', label: 'Shooting the moon', apply: (base) => withHouseRules(base, { shootTheMoon: true }) },
  ],
  tables: [
    { id: 'experts', label: 'Three Experts (Forecaster), tuned nerve', field: () => forecasterBot },
    { id: 'expert', label: 'One Expert among Standard bots (Tactician)', field: () => tacticianBot, hero: () => forecasterBot },
  ],
  probes: [
    {
      id: 'moons',
      label: 'Hands with a moon',
      percent: true,
      measure: (_def, state) => (state.phase.kind === 'scoring' && state.phase.result.breakdown.some((b) => b['shotTheMoon'] === true) ? 1 : 0),
    },
    {
      id: 'worst',
      label: 'Penalty cards’ worth taken by the worst-hit seat',
      measure: (_def, state) => (state.phase.kind === 'scoring' ? Math.max(...state.phase.result.raw) : undefined),
    },
    {
      id: 'spread',
      label: 'Points between best and worst seat',
      measure: (def, state) => {
        if (state.phase.kind !== 'scoring') return undefined;
        const s = state.phase.result.handScores.slice(0, def.seatCount ?? 4);
        return Math.max(...s) - Math.min(...s);
      },
    },
  ],
  hopes: [
    { probe: 'moons', want: 'up' },
    { probe: 'spread', want: 'up' },
    { probe: 'heroScore', table: 'expert', want: 'up' },
  ],
  settle: {
    styles: [nerve('tuned', 'the tuned nerve', 0), nerve('bold', 'a bold nerve', 1), nerve('cautious', 'a cautious nerve', -1), nerve('never', 'never planning a moon', -Infinity)],
  },
};

export default spec;
