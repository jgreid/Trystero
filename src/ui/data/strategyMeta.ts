// Bot-strategy display metadata. Verbatim port of the Stage 1 artifact's BOT_STRATEGIES map.
// Settings, scoreboards, and bot panels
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
      'Standard. Plays by rules of thumb: tracks what has gone in each suit and adjusts trick by trick.',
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
      'Expert. Plays each card out on imagined deals and keeps the one that scores best. The bot a table seats in every game but Bridge.',
  },
  strategist: {
    id: 'strategist',
    name: 'Strategist',
    short: 'Strat',
    description:
      'Information-Set MCTS. Builds a tree of imagined futures and learns which branches keep paying off via UCB1 tree exploration. In Bridge it switches to a double-dummy engine: it samples plausible layouts, solves each exactly, and plays the move that wins most often.',
  },
};
