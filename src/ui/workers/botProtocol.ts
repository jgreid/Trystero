// The bot Web Worker's protocol (V3_HARDENING_PLAN E9) and the one function
// both sides run. A request carries everything a decision needs as plain
// data — the engine is pure and HandState is JSON-safe — including the
// seat's PRNG state word, which comes back advanced, so a move made in the
// worker is exactly the move the same bot would make in-thread.

import { atSeats, type HandState, type Move, type SeatIndex } from '../../core/types.js';
import { BOTS, strategistBot, type Reasoning } from '../../bots/index.js';
import { temperamentOf } from '../../bots/temperament.js';
import { chooseMoveForPhase } from '../../core/botMove.js';
import { gameById } from '../../games/index.js';
import { mulberry32 } from '../../modules/prng.js';
import type { BiddingAgreements } from '../../bots/bridgeSystems.js';

export interface BotRequest {
  readonly id: number;
  readonly strategyId: string;
  readonly defId: string;
  /** The table's size where it is not the game's usual one (`GameDef.seatOptions`). */
  readonly seats?: number;
  readonly state: HandState;
  readonly seat: SeatIndex;
  /** The seat's PRNG state word (`SeedablePRNG.state()`). */
  readonly rngState: number;
  /** Bridge bidding systems (plain data); absent = Standard American. */
  readonly agreements?: BiddingAgreements;
  /** The seat's name where it is one of the table's regulars: its temperament is drawn from it (bots/temperament.ts). */
  readonly name?: string;
}

export type BotReply =
  | {
      readonly id: number;
      readonly ok: true;
      readonly move: Move | null;
      /** The seat's PRNG state after the decision; resume the stream from it. */
      readonly rngState: number;
      /** The Strategist's candidates for this decision (the reasoning peek). */
      readonly reasoning: Reasoning | null;
    }
  | { readonly id: number; readonly ok: false; readonly error: string };

/** Look up the strategy and game a request names. */
function resolve(req: BotRequest) {
  const strategy = BOTS[req.strategyId];
  const base = gameById(req.defId);
  const def = base ? atSeats(base, req.seats) : base;
  if (!strategy) throw new Error(`no bot registered for strategy "${req.strategyId}"`);
  if (!def) throw new Error(`unknown game "${req.defId}"`);
  return { strategy, def };
}

/** Make the decision a request asks for. Never throws: a failure is an `ok: false` reply. */
export function runBotRequest(req: BotRequest): BotReply {
  try {
    const { strategy, def } = resolve(req);
    const rng = mulberry32(req.rngState);
    const move = chooseMoveForPhase(strategy, {
      state: req.state,
      def,
      seat: req.seat,
      rng,
      ...(req.agreements ? { agreements: req.agreements } : {}),
      ...(req.name !== undefined ? { temperament: temperamentOf(req.name) } : {}),
    });
    const reasoning = req.strategyId === strategistBot.id ? (strategistBot.lastReasoning.get(req.seat) ?? null) : null;
    return { id: req.id, ok: true, move, rngState: rng.state(), reasoning };
  } catch (err) {
    return { id: req.id, ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** As `runBotRequest`, first loading whatever the bot needs to play at full strength. */
export async function handleBotRequest(req: BotRequest): Promise<BotReply> {
  try {
    const { strategy, def } = resolve(req);
    await strategy.prepare?.(def)?.catch(() => undefined);
  } catch {
    /* runBotRequest reports it */
  }
  return runBotRequest(req);
}
