// Bot-strategy display metadata. Verbatim port of the Stage 1 artifact's BOT_STRATEGIES map
// (artifact/trystero.jsx:1030-1038). Settings, scoreboards, and bot panels
// reach in for the short label and description.

export interface StrategyMeta {
  readonly id: string;
  readonly name: string;
  readonly short: string;
  readonly description: string;
}

export const STRATEGY_META: Readonly<Record<string, StrategyMeta>> = {
  human: {
    id: 'human',
    name: 'Human',
    short: 'Human',
    description: 'Click a card to play.',
  },
  random: {
    id: 'random',
    name: 'Random',
    short: 'Rand',
    description: 'Picks a random legal card. Baseline for comparison.',
  },
  saboteur: {
    id: 'saboteur',
    name: 'Saboteur',
    short: 'Sabo',
    description:
      'Deliberately picks the worst legal move. A floor — anyone above it is doing something.',
  },
  tactician: {
    id: 'tactician',
    name: 'Tactician',
    short: 'Tact',
    description:
      'Rule-based reactive play. Tracks rank in each suit and adjusts trick by trick.',
  },
  specialist: {
    id: 'specialist',
    name: 'Specialist',
    short: 'Spec',
    description:
      'Picks 2 target suits at hand start and commits to scoring there. Dumps the others.',
  },
  forecaster: {
    id: 'forecaster',
    name: 'Forecaster',
    short: 'Fcst',
    description:
      'Monte Carlo simulation. Samples futures and picks the move with the best expected score.',
  },
  strategist: {
    id: 'strategist',
    name: 'Strategist',
    short: 'Strat',
    description:
      'Information-Set MCTS. Builds a tree of imagined futures and learns which branches keep paying off via UCB1 tree exploration. In Bridge it switches to a double-dummy engine: it samples plausible layouts, solves each exactly, and plays the move that wins most often.',
  },
};
