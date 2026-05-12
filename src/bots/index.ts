// Bot registry. Forecaster and Strategist are deferred — see STAGE2_PLAN.md.

import { randomBot } from './random.js';
import { tacticianBot } from './tactician.js';
import { saboteurBot } from './saboteur.js';
import { specialistBot } from './specialist.js';
import { forecasterBot } from './forecaster.js';
import type { BotStrategy } from './types.js';

export const BOTS: Readonly<Record<string, BotStrategy>> = {
  random: randomBot,
  saboteur: saboteurBot,
  tactician: tacticianBot,
  specialist: specialistBot,
  forecaster: forecasterBot,
};

export { randomBot, tacticianBot, saboteurBot, specialistBot, forecasterBot };
export type { BotStrategy, BotContext } from './types.js';
export type { TacticianStyle } from './styles.js';
