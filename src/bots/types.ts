// Bot interface. Every strategy implements `chooseCard` and (optionally)
// `chooseBid` / `choosePass`. The engine never branches on strategy id;
// it asks the strategy to choose.

import type { BiddingAgreements, Call, Card, GameDef, HandState, Premium, PRNG, SeatIndex, TrumpCall } from '../core/types.js';

export interface BotContext {
  readonly state: HandState;
  readonly def: GameDef;
  readonly seat: SeatIndex;
  readonly rng: PRNG;
  /**
   * The partnerships' bidding systems (Bridge). Public, like a convention
   * card. Absent: every side plays Standard American, as before.
   */
  readonly agreements?: BiddingAgreements;
  /**
   * The decision must depend only on `state` and `rng`: no wall-clock search
   * budget. Set by drivers whose result must be the same on every machine
   * (the Bridge field, which every player of a daily board is scored against:
   * with the interactive 500 ms budget a slower or busier device searched
   * fewer layouts, played a different card and so scored the same result
   * against a different field). Absent: budgets apply, as at a live table.
   */
  readonly deterministic?: boolean;
}

export interface BotStrategy {
  readonly id: string;
  readonly name: string;
  readonly chooseCard: (ctx: BotContext) => Card;
  readonly chooseBid?: (ctx: BotContext) => number;
  readonly choosePass?: (ctx: BotContext) => readonly Card[];
  /**
   * Bid-by-discard (Ninety-Nine): the bid-cards and an optional premium.
   * Optional — drivers fall back to `choosePass` with no premium.
   */
  readonly chooseDiscard?: (ctx: BotContext) => { readonly cards: readonly Card[]; readonly premium: Premium | null };
  /** Bridge: choose an auction call. Optional — drivers fall back to randomCall. */
  readonly chooseCall?: (ctx: BotContext) => Call;
  /** Euchre: order up / pass / name / discard. Optional — drivers fall back to `fallbackTrumpCall`. */
  readonly chooseTrumpCall?: (ctx: BotContext) => TrumpCall;
  /**
   * Optional: load code this bot needs to play `def` at full strength (a lazy
   * chunk). Returns a promise while there is something to wait for, `null`
   * when the bot is ready (or there is nothing to load, or loading already
   * failed). Drivers that can wait — the local UI loop, the tournament runner,
   * `LocalClient` — call it before a move; the choose* methods never throw for
   * want of it, they degrade to a weaker legal move.
   */
  readonly prepare?: (def: GameDef) => Promise<void> | null;
}

/** Wait until every bot is ready for `def` (see `BotStrategy.prepare`). Never rejects. */
export async function prepareBots(bots: readonly BotStrategy[], def: GameDef): Promise<void> {
  await Promise.all(bots.map((b) => b.prepare?.(def)?.catch(() => undefined)));
}
