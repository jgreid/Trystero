// Which bot a server seats for a game.
//
// A table on a server meets the bot the same game seats for a player alone:
// the one its def recommends (`botHints.recommended`, read through
// `recommendedBot`). That is the Forecaster wherever the Arena measured it
// ahead of the rule-based Tactician, the Strategist at Bridge (the Tactician
// knows nothing of a dummy or a contract and gives away about six tricks a
// board there, against about one: bench/bridge-play-audit.ts, 2026-12-08),
// and the Tactician otherwise.
//
// Both search bots run here without a clock. The Forecaster never had one (a
// fixed number of sampled deals a decision). The Strategist runs as it does
// for any table that has no clock to trust (`BotContext.deterministic`): a
// fixed number of layouts a decision and no wall-clock budget. A Cloudflare
// Worker's clock does not advance while it computes, so a time budget there
// would never end the search.
//
// The choice reads the def, never a game id.

import { recommendedBot, type GameDef } from '../core/types.js';
import type { BotContext, BotStrategy } from '../bots/types.js';
import { tacticianBot } from '../bots/tactician.js';
import { forecasterBot } from '../bots/forecaster.js';
import { strategistBot } from '../bots/strategist.js';

const fixed = (ctx: BotContext): BotContext => ({ ...ctx, deterministic: true });

export interface ServerBotSearch {
  readonly engine: 'dds' | 'in-house' | 'rules';
  /** Layouts solved for that card (0 for 'rules'). */
  readonly layouts: number;
}
let lastSearch: ServerBotSearch | null = null;

/** The Strategist with every decision made without a clock. */
export const serverStrategistBot: BotStrategy = {
  id: strategistBot.id,
  name: strategistBot.name,
  chooseCard: (ctx) => {
    const card = strategistBot.chooseCard(fixed(ctx));
    // A forced card carries no engine; keep the last card that had a choice.
    const reasoning = strategistBot.lastReasoning.get(ctx.seat);
    if (reasoning?.engine !== undefined) lastSearch = { engine: reasoning.engine, layouts: reasoning.worlds ?? 0 };
    return card;
  },
  ...(strategistBot.chooseBid ? { chooseBid: (ctx: BotContext) => strategistBot.chooseBid!(fixed(ctx)) } : {}),
  ...(strategistBot.choosePass ? { choosePass: (ctx: BotContext) => strategistBot.choosePass!(fixed(ctx)) } : {}),
  ...(strategistBot.chooseDiscard ? { chooseDiscard: (ctx: BotContext) => strategistBot.chooseDiscard!(fixed(ctx)) } : {}),
  ...(strategistBot.chooseCall ? { chooseCall: (ctx: BotContext) => strategistBot.chooseCall!(fixed(ctx)) } : {}),
  ...(strategistBot.chooseTrumpCall ? { chooseTrumpCall: (ctx: BotContext) => strategistBot.chooseTrumpCall!(fixed(ctx)) } : {}),
  ...(strategistBot.prepare ? { prepare: (def: GameDef) => strategistBot.prepare!(def) } : {}),
};

export interface ServerBotOptions {
  /**
   * False: the Tactician at every game. A host whose plan cannot pay for the
   * search (the Forecaster's 5–150 ms of CPU a decision, the Strategist's
   * 20–250 ms a card at Bridge; a Workers Free invocation gets about 10)
   * turns it off rather than have its rooms killed mid-hand. Default true.
   */
  readonly search?: boolean;
}

/** The bot a server seats in an empty chair, or as an absent player's stand-in, at `def`. */
export function serverBotFor(def: GameDef, opts: ServerBotOptions = {}): BotStrategy {
  if (opts.search === false) return tacticianBot;
  const id = recommendedBot(def);
  return id === 'strategist' ? serverStrategistBot : id === 'forecaster' ? forecasterBot : tacticianBot;
}

/**
 * What decided the server Strategist's most recent card with a choice: 'dds'
 * (the search over DDS), 'in-house' or 'rules' (DDS or the play chunk did not
 * load: far weaker), or null before its first such card. For a host's log.
 */
export function serverBotSearch(): ServerBotSearch | null {
  return lastSearch;
}
