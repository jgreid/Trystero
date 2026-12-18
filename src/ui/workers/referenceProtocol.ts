// The other table's worker protocol (Duplicate Bridge (IMPs), GameDef.referenceTable).
// The whole second table is one request: the dealt hand and a bot strategy
// per seat go in, the other table's result comes out. It runs on its own
// worker (reference.worker.ts), so it neither queues behind nor delays the
// bots at the player's own table, and it never touches their reasoning peek.

import type { HandState, ReferenceResult, SeatTuple } from '../../core/types.js';
import { BOTS } from '../../bots/index.js';
import { gameById } from '../../games/index.js';
import { chairFieldResult, otherTableResult } from '../../sim/runner.js';

export interface ReferenceRequest {
  readonly id: number;
  readonly defId: string;
  /** The hand exactly as dealt (no moves made). */
  readonly dealt: HandState;
  /** The bot strategy that plays each seat at the other table. */
  readonly strategyIds: SeatTuple<string>;
  /**
   * A daily hand's field (Hearts, Spades): one table per entry, that bot in
   * seat 0 (the player's chair) and `strategyIds` in the other three. The def
   * needs no other table of its own.
   */
  readonly chairs?: readonly string[];
}

export type ReferenceReply =
  | { readonly id: number; readonly ok: true; readonly reference: ReferenceResult }
  | { readonly id: number; readonly ok: false; readonly error: string };

function resolve(req: ReferenceRequest) {
  const def = gameById(req.defId);
  if (!def || (!def.referenceTable && !req.chairs)) throw new Error(`game "${req.defId}" has no other table`);
  const botOf = (id: string) => {
    const bot = BOTS[id];
    if (!bot) throw new Error(`no bot registered for strategy "${id}"`);
    return bot;
  };
  return { def, lineup: req.strategyIds.map(botOf), chairs: req.chairs?.map(botOf) };
}

/** Play the other table. Never throws: a failure is an `ok: false` reply. */
export function runReferenceRequest(req: ReferenceRequest): ReferenceReply {
  try {
    const { def, lineup, chairs } = resolve(req);
    return { id: req.id, ok: true, reference: chairs ? chairFieldResult(def, lineup, chairs, req.dealt) : otherTableResult(def, lineup, req.dealt) };
  } catch (err) {
    return { id: req.id, ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** As `runReferenceRequest`, first loading whatever the bots need to play at full strength. */
export async function handleReferenceRequest(req: ReferenceRequest): Promise<ReferenceReply> {
  try {
    const { def, lineup, chairs } = resolve(req);
    const refDef = def.referenceTable?.def ?? def;
    await Promise.all([...new Set([...lineup, ...(chairs ?? [])])].map((b) => b.prepare?.(refDef)?.catch(() => undefined)));
  } catch {
    /* runReferenceRequest reports it */
  }
  return runReferenceRequest(req);
}
