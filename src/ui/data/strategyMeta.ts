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
  novice: {
    id: 'novice',
    name: 'Novice',
    short: 'Nov',
    description:
      'Knows the rules and plays one trick at a time: wins with its best card, counts nothing, bids hopefully.',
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
      'Plays by rules of thumb: tracks what has gone in each suit and adjusts trick by trick.',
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
      'Plays each card out on imagined deals and keeps the one that scores best.',
  },
  strategist: {
    id: 'strategist',
    name: 'Strategist',
    short: 'Strat',
    description:
      'Imagines the hidden hands many ways, solves each one exactly, and plays the card that wins most often.',
  },
};

/** The bots a player picks between, weakest first: the third is the game's own expert (`recommendedBot`). */
export const LADDER = ['novice', 'tactician'] as const;

/**
 * Games with one bot level (4.7): the Arena found no step between the bots at Knockout Whist (400 deals), so
 * the player is not asked to choose between names that play alike.
 */
const ONE_LEVEL: ReadonlySet<string> = new Set(['knockoutWhist']);
export const oneBotLevel = (gameId: string): boolean => ONE_LEVEL.has(gameId);

/**
 * A seat's bot in the player's words (4.7): Beginner, Standard or Expert, whatever engine plays it (the expert
 * is the Forecaster, the Strategist at Bridge). A bot off the ladder (a test bot from an old save) keeps its
 * own name. `single`: the game has one level, and every bot on the ladder is just "Bot".
 */
export function levelName(strategy: string, expert: string, single = false): string {
  const onLadder = strategy === expert || (LADDER as readonly string[]).includes(strategy);
  if (single && onLadder) return 'Bot';
  if (strategy === 'novice') return 'Beginner';
  if (strategy === 'tactician') return 'Standard';
  if (strategy === expert) return 'Expert';
  return STRATEGY_META[strategy]?.name ?? strategy;
}
