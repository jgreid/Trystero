// Where the other table is played (Duplicate Bridge (IMPs)): a dedicated Web Worker
// when there is one, in-thread otherwise (tests, old browsers). One request
// per deal; a worker that fails answers its pending requests in-thread, so
// every request resolves.

import type { HandState, ReferenceResult, SeatTuple } from '../../core/types.js';
import {
  handleReferenceRequest,
  type ReferenceReply,
  type ReferenceRequest,
} from '../workers/referenceProtocol.js';
import type { SeatStrategyId } from './persistence.js';

/**
 * The bots that play the other table for a table seated `seats`: a bot seat
 * keeps its own strategy; a human seat is played by their partner's bot, else
 * the bot on their left, else the Tactician (an all-human table).
 */
export function otherTableStrategies(seats: SeatTuple<SeatStrategyId>): SeatTuple<string> {
  const botAt = (s: number): string | null => {
    const id = seats[((s % 4) + 4) % 4 as 0 | 1 | 2 | 3];
    return id === 'human' ? null : id;
  };
  const pick = (s: number): string => botAt(s) ?? botAt(s + 2) ?? botAt(s + 1) ?? botAt(s + 3) ?? 'tactician';
  return [pick(0), pick(1), pick(2), pick(3)];
}

type Request = Omit<ReferenceRequest, 'id'>;

export class ReferenceRunner {
  private worker: Worker | null = null;
  private broken = false;
  private nextId = 1;
  private readonly pending = new Map<number, { req: Request; resolve: (r: ReferenceReply) => void }>();

  constructor(private readonly makeWorker: (() => Worker) | null = defaultWorkerFactory()) {}

  /** The other table's result, or null if it could not be played. */
  async play(defId: string, dealt: HandState, strategyIds: SeatTuple<string>, chairs?: readonly string[]): Promise<ReferenceResult | null> {
    const reply = await this.send({ defId, dealt, strategyIds, ...(chairs ? { chairs } : {}) });
    if (!reply.ok) {
      console.error('[referenceRunner] the other table failed', reply.error);
      return null;
    }
    return reply.reference;
  }

  dispose(): void {
    this.fail();
  }

  private send(req: Request): Promise<ReferenceReply> {
    const worker = this.ensureWorker();
    if (worker === null) return handleReferenceRequest({ ...req, id: 0 });
    const id = this.nextId++;
    return new Promise<ReferenceReply>((resolve) => {
      this.pending.set(id, { req, resolve });
      try {
        worker.postMessage({ ...req, id } satisfies ReferenceRequest);
      } catch {
        this.fail();
      }
    });
  }

  private ensureWorker(): Worker | null {
    if (this.worker !== null || this.broken) return this.worker;
    if (this.makeWorker === null) return null;
    try {
      const worker = this.makeWorker();
      worker.addEventListener('message', (event: MessageEvent<ReferenceReply>) => {
        const entry = this.pending.get(event.data.id);
        if (entry === undefined) return;
        this.pending.delete(event.data.id);
        entry.resolve(event.data);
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
    for (const { req, resolve } of orphans) void handleReferenceRequest({ ...req, id: 0 }).then(resolve);
  }
}

function defaultWorkerFactory(): (() => Worker) | null {
  if (typeof Worker === 'undefined') return null;
  return () => new Worker(new URL('../workers/reference.worker.ts', import.meta.url), { type: 'module' });
}
