// Bot registry. Forecaster and Strategist are deferred — see STAGE2_PLAN.md.

import { randomBot, randomCall } from './random.js';
import { tacticianBot } from './tactician.js';
import { saboteurBot } from './saboteur.js';
import { specialistBot } from './specialist.js';
import { forecasterBot } from './forecaster.js';
import { strategistBot, makeStrategistBot } from './strategist.js';
import type { BotStrategy } from './types.js';

export const BOTS: Readonly<Record<string, BotStrategy>> = {
  random: randomBot,
  saboteur: saboteurBot,
  tactician: tacticianBot,
  specialist: specialistBot,
  forecaster: forecasterBot,
  strategist: strategistBot,
};

export {
  randomBot,
  randomCall,
  tacticianBot,
  saboteurBot,
  specialistBot,
  forecasterBot,
  strategistBot,
  makeStrategistBot,
};
export type { Reasoning, StrategistConfig } from './strategist.js';
export type { BotStrategy, BotContext } from './types.js';
export type { TacticianStyle } from './styles.js';
