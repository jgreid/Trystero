// Bot interface. Every strategy implements `chooseCard` and (optionally)
// `chooseBid` / `choosePass`. The engine never branches on strategy id;
// it asks the strategy to choose.

import type { Call, Card, GameDef, HandState, PRNG, SeatIndex } from '../core/types.js';

export interface BotContext {
  readonly state: HandState;
  readonly def: GameDef;
  readonly seat: SeatIndex;
  readonly rng: PRNG;
}

export interface BotStrategy {
  readonly id: string;
  readonly name: string;
  readonly chooseCard: (ctx: BotContext) => Card;
  readonly chooseBid?: (ctx: BotContext) => number;
  readonly choosePass?: (ctx: BotContext) => readonly Card[];
  /** Bridge: choose an auction call. Optional — drivers fall back to randomCall. */
  readonly chooseCall?: (ctx: BotContext) => Call;
}
