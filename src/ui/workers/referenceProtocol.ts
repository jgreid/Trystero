// The other table's worker protocol (Duplicate Bridge (IMPs), GameDef.referenceTable).
// The whole second table is one request: the dealt hand and a bot strategy
// per seat go in, the other table's result comes out. It runs on its own
// worker (reference.worker.ts), so it neither queues behind nor delays the
// bots at the player's own table, and it never touches their reasoning peek.

import type { HandState, ReferenceResult, SeatTuple } from '../../core/types.js';
import { BOTS } from '../../bots/index.js';
import { gameById } from '../../games/index.js';
import { otherTableResult } from '../../sim/runner.js';

export interface ReferenceRequest {
  readonly id: number;
  readonly defId: string;
  /** The hand exactly as dealt (no moves made). */
  readonly dealt: HandState;
  /** The bot strategy that plays each seat at the other table. */
  readonly strategyIds: SeatTuple<string>;
}

export type ReferenceReply =
  | { readonly id: number; readonly ok: true; readonly reference: ReferenceResult }
  | { readonly id: number; readonly ok: false; readonly error: string };

function resolve(req: ReferenceRequest) {
  const def = gameById(req.defId);
  if (!def?.referenceTable) throw new Error(`game "${req.defId}" has no other table`);
  const lineup = req.strategyIds.map((id) => {
    const bot = BOTS[id];
    if (!bot) throw new Error(`no bot registered for strategy "${id}"`);
    return bot;
  });
  return { def, lineup };
}

/** Play the other table. Never throws: a failure is an `ok: false` reply. */
export function runReferenceRequest(req: ReferenceRequest): ReferenceReply {
  try {
    const { def, lineup } = resolve(req);
    return { id: req.id, ok: true, reference: otherTableResult(def, lineup, req.dealt) };
  } catch (err) {
    return { id: req.id, ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** As `runReferenceRequest`, first loading whatever the bots need to play at full strength. */
export async function handleReferenceRequest(req: ReferenceRequest): Promise<ReferenceReply> {
  try {
    const { def, lineup } = resolve(req);
    const refDef = def.referenceTable!.def;
    await Promise.all([...new Set(lineup)].map((b) => b.prepare?.(refDef)?.catch(() => undefined)));
  } catch {
    /* runReferenceRequest reports it */
  }
  return runReferenceRequest(req);
}
