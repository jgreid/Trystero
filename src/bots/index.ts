// Bot registry. Saboteur / Specialist / Forecaster / Strategist are
// deferred — see STAGE2_PLAN.md.

import { randomBot } from './random.js';
import { tacticianBot } from './tactician.js';
import type { BotStrategy } from './types.js';

export const BOTS: Readonly<Record<string, BotStrategy>> = {
  random: randomBot,
  tactician: tacticianBot,
};

export { randomBot, tacticianBot };
export type { BotStrategy, BotContext } from './types.js';
export type { TacticianStyle } from './styles.js';
