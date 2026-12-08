// Where the local table's bots think (V3_HARDENING_PLAN E9).
//
// In a browser with Web Workers every decision runs in bot.worker.ts, so a
// Strategist search (hundreds of ms, more for Bridge) never blocks input or
// animation. Without one — jsdom under vitest, a browser that refuses the
// worker, or a worker that crashed — the same `runBotRequest` runs in-thread
// and answers synchronously, which keeps the in-thread behaviour (and every
// test that relies on it) exactly as it was.

import { handleBotRequest, runBotRequest, type BotReply, type BotRequest } from '../workers/botProtocol.js';
import type { Reasoning } from '../../bots/index.js';
import type { SeatIndex } from '../../core/types.js';

export type BotDecision = Omit<BotRequest, 'id'>;

/** The latest Strategist reasoning per seat, whichever side computed it (the peek reads it). */
const reasoningBySeat = new Map<SeatIndex, Reasoning>();
export function botReasoning(seat: SeatIndex): Reasoning | null {
  return reasoningBySeat.get(seat) ?? null;
}

/**
 * What decided the Bridge bots' cards so far at this table, for "copy
 * diagnostics": e.g. "dds 41 (avg 19 layouts), rules 2". A device on which the
 * DDS chunk never loads shows "in-house" and "rules" only, and its bots give
 * away about three times the tricks (bench/bridge-play-audit.ts --no-dds).
 */
const engineCounts = new Map<string, number>();
let layoutsSolved = 0;
export function bridgeEngineSummary(): string | null {
  if (engineCounts.size === 0) return null;
  const dds = engineCounts.get('dds') ?? 0;
  return [...engineCounts]
    .map(([engine, n]) => (engine === 'dds' && dds > 0 ? `dds ${n} (avg ${Math.round(layoutsSolved / dds)} layouts)` : `${engine} ${n}`))
    .join(', ');
}

function remember(req: BotDecision, reply: BotReply): BotReply {
  if (reply.ok) {
    // Only a card just played: the seat's last reasoning also rides on its calls.
    const engine = reply.move?.kind === 'play' ? reply.reasoning?.engine : undefined;
    if (engine !== undefined) {
      engineCounts.set(engine, (engineCounts.get(engine) ?? 0) + 1);
      if (engine === 'dds') layoutsSolved += reply.reasoning?.worlds ?? 0;
    }
    if (reply.reasoning !== null) reasoningBySeat.set(req.seat, reply.reasoning);
    else reasoningBySeat.delete(req.seat);
  }
  return reply;
}

export class BotRunner {
  private worker: Worker | null = null;
  /** Set once the worker failed to start or crashed: think in-thread from then on. */
  private broken = false;
  private nextId = 1;
  private readonly pending = new Map<number, { req: BotDecision; resolve: (r: BotReply) => void }>();

  constructor(private readonly makeWorker: (() => Worker) | null = defaultWorkerFactory()) {}

  /** Whether decisions go to a worker (asynchronously). */
  get offThread(): boolean {
    return this.ensureWorker() !== null;
  }

  /**
   * Decide. Returns the reply directly when thinking in-thread, a promise
   * when a worker thinks. A worker that dies answers its pending requests
   * in-thread, so every call resolves.
   */
  choose(req: BotDecision): BotReply | Promise<BotReply> {
    const worker = this.ensureWorker();
    if (worker === null) return remember(req, runBotRequest({ ...req, id: 0 }));
    const id = this.nextId++;
    return new Promise<BotReply>((resolve) => {
      this.pending.set(id, { req, resolve });
      try {
        worker.postMessage({ ...req, id } satisfies BotRequest);
      } catch {
        this.fail();
      }
    });
  }

  /** Stop the worker; pending requests are answered in-thread. */
  dispose(): void {
    this.fail();
  }

  private ensureWorker(): Worker | null {
    if (this.worker !== null || this.broken) return this.worker;
    if (this.makeWorker === null) return null;
    try {
      const worker = this.makeWorker();
      worker.addEventListener('message', (event: MessageEvent<BotReply>) => {
        const entry = this.pending.get(event.data.id);
        if (entry === undefined) return;
        this.pending.delete(event.data.id);
        entry.resolve(remember(entry.req, event.data));
      });
      worker.addEventListener('error', () => this.fail());
      this.worker = worker;
    } catch {
      this.broken = true;
    }
    return this.worker;
  }

  private fail(): void {
    this.broken = true;
    this.worker?.terminate();
    this.worker = null;
    const orphans = [...this.pending.values()];
    this.pending.clear();
    // In-thread, but still loading what the bot needs (a game's bot kit, the
    // Bridge play) first: these callers are already waiting on a promise.
    for (const { req, resolve } of orphans) {
      void handleBotRequest({ ...req, id: 0 }).then((reply) => resolve(remember(req, reply)));
    }
  }
}

function defaultWorkerFactory(): (() => Worker) | null {
  if (typeof Worker === 'undefined') return null;
  return () => new Worker(new URL('../workers/bot.worker.ts', import.meta.url), { type: 'module' });
}
