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
  /**
   * How this seat likes to play, apart from how well (`withTemperament`).
   * Absent: neutral, the tuned play.
   */
  readonly temperament?: Temperament;
}

/**
 * A bot's temperament: what it prefers among plays it values about equally,
 * and how thin a chance it will take on a set piece. It is separate from
 * skill (which bot sits in the chair): a temperament may change what a seat
 * tries, and is measured not to make it lose more. Each dial runs from −1 to
 * +1 with 0 the tuned play.
 */
export interface Temperament {
  /**
   * Nerve: −1 waits for sure things, +1 tries thin ones. Read where a bot
   * weighs a risky set piece against the ordinary play: the planned moon in
   * Hearts (bots/moon.ts `moonThreshold`), the misère bid in Five Hundred.
   */
  readonly nerve?: number;
  /**
   * Aim: −1 plays its own hand, +1 goes after whoever is winning the match.
   * Read where a def's reward weighs the other seats (`RewardStyle`): in
   * Hearts, how much it matters who the points land on.
   */
  readonly aim?: number;
  /**
   * Tempo: −1 sits back and lets the others commit, +1 forces the play. Read
   * where the search bot leads (bots/tempo.ts): among leads its play-outs
   * cannot tell apart, whether it draws trumps or flushes the big penalty
   * card, or waits.
   */
  readonly tempo?: number;
}

/** `bot` with every decision made in the context `change` gives: the one place that lists a bot's decisions. */
export function withContext(bot: BotStrategy, change: (ctx: BotContext) => BotContext): BotStrategy {
  const wrap = <R>(f: ((ctx: BotContext) => R) | undefined): ((ctx: BotContext) => R) | undefined =>
    f ? (ctx) => f(change(ctx)) : undefined;
  const opt = <K extends 'chooseBid' | 'choosePass' | 'chooseDiscard' | 'chooseCall' | 'chooseTrumpCall' | 'chooseClaim' | 'chooseSignal' | 'chooseChallenge'>(k: K): Pick<BotStrategy, K> | object => {
    const f = wrap(bot[k] as ((ctx: BotContext) => unknown) | undefined);
    return f ? { [k]: f } : {};
  };
  return {
    ...bot,
    chooseCard: wrap(bot.chooseCard)!,
    ...opt('chooseBid'),
    ...opt('choosePass'),
    ...opt('chooseDiscard'),
    ...opt('chooseCall'),
    ...opt('chooseTrumpCall'),
    ...opt('chooseClaim'),
    ...opt('chooseSignal'),
    ...opt('chooseChallenge'),
  } as BotStrategy;
}

/** `bot` playing with `temperament`: the same skill, another disposition. */
export const withTemperament = (bot: BotStrategy, temperament: Temperament): BotStrategy =>
  withContext(bot, (ctx) => (ctx.temperament ? ctx : { ...ctx, temperament }));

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
  /** Co-operative briefing: the task to take, and the number it names if it asks for one. Optional: drivers take the first open task. */
  readonly chooseClaim?: (ctx: BotContext) => { readonly task: number; readonly value?: number };
  /** Co-operative play: the card to show as a signal now, or null to hold it. Optional: drivers never signal. */
  readonly chooseSignal?: (ctx: BotContext) => Card | null;
  /** Sealed bids (Under the Rose): the bid to call at this lead, or null to call nobody. Optional: drivers never call. */
  readonly chooseChallenge?: (ctx: BotContext) => { readonly target: SeatIndex; readonly bid: number } | null;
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
