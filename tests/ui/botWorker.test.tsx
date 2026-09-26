// V3_HARDENING_PLAN E9: bot decisions off the main thread.
//   - the worker's request handler makes exactly the move the same bot makes
//     in-thread for a fixed seed, and hands back the advanced PRNG state;
//   - BotRunner answers in-thread without a Worker, asynchronously with one,
//     and in-thread again for whatever a crashed worker left pending;
//   - useMatch plays a whole trick through a (fake) Worker and ignores an
//     answer for a table that has moved on.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import './setup.js';
import { handleBotRequest, runBotRequest, type BotReply, type BotRequest } from '../../src/ui/workers/botProtocol.js';
import { BotRunner, botReasoning } from '../../src/ui/data/botRunner.js';
import { useMatch } from '../../src/ui/hooks/useMatch.js';
import { chooseMoveForPhase } from '../../src/bots/chooseMove.js';
import { BOTS } from '../../src/bots/index.js';
import { applyMove, dealHand, makeMatch } from '../../src/core/engine.js';
import { bridge, hearts, ohHell, whist } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import type { GameDef, HandState, SeatIndex } from '../../src/core/types.js';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Whose decision it is in `state`. */
function actor(state: HandState): SeatIndex {
  switch (state.phase.kind) {
    case 'bidding':
      return state.phase.bidder;
    case 'auction':
      return state.phase.toCall;
    case 'playing':
      return state.phase.currentPlayer;
    case 'passing':
      return state.phase.pass.selections.findIndex((s) => s === null) as SeatIndex;
    default:
      throw new Error('no decision in scoring');
  }
}

describe('the worker protocol makes the in-thread move (E9)', () => {
  const cases: [string, GameDef, number][] = [
    ['whist', whist, 1],
    ['hearts', hearts, 2],
    ['ohHell', ohHell, 3],
  ];
  for (const strategyId of ['tactician', 'strategist', 'random']) {
    for (const [name, def, seed] of cases) {
      it(`${strategyId} in ${name}: the same six decisions and PRNG stream`, () => {
        // The Strategist reuses its search tree between a seat's turns, so the
        // comparison is two whole sequences, each from an empty cache: the
        // worker's (its own instance) and the in-thread one.
        const strategy = BOTS[strategyId]!;
        const clear = () => (strategy as { clearCache?: () => void }).clearCache?.();
        const start = dealHand(def, makeMatch(def), mulberry32(seed));
        const viaProtocol: unknown[] = [];
        clear();
        let state = start;
        for (let i = 0; i < 6; i++) {
          const reply = runBotRequest({ id: 1, strategyId, defId: def.id, state, seat: actor(state), rngState: 1000 + i * 17 });
          if (!reply.ok || !reply.move) throw new Error('no move');
          viaProtocol.push([reply.move, reply.rngState]);
          state = applyMove(def, state, reply.move);
        }
        const inThread: unknown[] = [];
        clear();
        state = start;
        for (let i = 0; i < 6; i++) {
          const seat = actor(state);
          const rng = mulberry32(1000 + i * 17);
          const move = chooseMoveForPhase(strategy, { state, def, seat, rng }, state)!;
          inThread.push([move, rng.state()]);
          state = applyMove(def, state, move);
        }
        expect(viaProtocol).toEqual(inThread);
      });
    }
  }

  it('reports a throwing bot and an unknown bot or game as ok: false, never throws', () => {
    const state = dealHand(whist, makeMatch(whist), mulberry32(1));
    vi.spyOn(BOTS.random!, 'chooseCard').mockImplementation(() => {
      throw new Error('bot exploded');
    });
    const base = { id: 7, defId: 'whist', state, seat: actor(state), rngState: 1 };
    expect(runBotRequest({ ...base, strategyId: 'random' })).toEqual({ id: 7, ok: false, error: 'bot exploded' });
    expect(runBotRequest({ ...base, strategyId: 'nobody' }).ok).toBe(false);
    expect(runBotRequest({ ...base, strategyId: 'random', defId: 'euchre' }).ok).toBe(false);
  });

  it('handleBotRequest loads the Strategist\'s Bridge play first, then plays it with its reasoning', async () => {
    // Deal Bridge and let the Tactician bid the auction out.
    let state = dealHand(bridge, makeMatch(bridge), mulberry32(4));
    while (state.phase.kind === 'auction') {
      const r = runBotRequest({ id: 0, strategyId: 'tactician', defId: 'bridge', state, seat: actor(state), rngState: 3 });
      if (!r.ok || !r.move) throw new Error('auction stalled');
      state = applyMove(bridge, state, r.move);
    }
    expect(state.phase.kind).toBe('playing');
    const reply = await handleBotRequest({ id: 2, strategyId: 'strategist', defId: 'bridge', state, seat: actor(state), rngState: 9 });
    expect(reply.ok).toBe(true);
    if (reply.ok) {
      expect(reply.move?.kind).toBe('play');
      // Reasoning is kept only on the PIMC path; the not-yet-loaded fallback clears it.
      expect(reply.reasoning).not.toBeNull();
      expect(reply.move?.kind === 'play' && reply.reasoning?.chosen).toBe(reply.move?.kind === 'play' ? reply.move.card.id : null);
    }
  });
});

/** A Worker stand-in that runs the real handler, asynchronously, as the browser would. */
class FakeWorker {
  static instances: FakeWorker[] = [];
  readonly listeners = new Map<string, ((e: unknown) => void)[]>();
  terminated = false;
  posted: BotRequest[] = [];
  /** When set, requests are held until `release()`. */
  hold = false;
  private held: BotRequest[] = [];
  constructor() {
    FakeWorker.instances.push(this);
  }
  addEventListener(type: string, fn: (e: unknown) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]);
  }
  postMessage(req: BotRequest): void {
    this.posted.push(req);
    if (this.hold) this.held.push(req);
    else void this.answer(req);
  }
  async release(): Promise<void> {
    const held = this.held;
    this.held = [];
    for (const req of held) await this.answer(req);
  }
  crash(): void {
    for (const fn of this.listeners.get('error') ?? []) fn({ type: 'error' });
  }
  terminate(): void {
    this.terminated = true;
  }
  private async answer(req: BotRequest): Promise<void> {
    const reply: BotReply = await handleBotRequest(structuredClone(req));
    if (this.terminated) return;
    for (const fn of this.listeners.get('message') ?? []) fn({ data: structuredClone(reply) });
  }
}

describe('BotRunner (E9)', () => {
  const state = dealHand(whist, makeMatch(whist), mulberry32(1));
  const req = { strategyId: 'tactician', defId: 'whist', state, seat: actor(state), rngState: 5 };

  it('without a Worker, answers in-thread and synchronously', () => {
    const runner = new BotRunner(null);
    expect(runner.offThread).toBe(false);
    const reply = runner.choose(req);
    expect(reply instanceof Promise).toBe(false);
    expect(reply).toMatchObject({ ok: true });
  });

  it('with one, answers through it — the same reply the in-thread path gives', async () => {
    FakeWorker.instances = [];
    const runner = new BotRunner(() => new FakeWorker() as unknown as Worker);
    expect(runner.offThread).toBe(true);
    const reply = await runner.choose(req);
    expect(FakeWorker.instances[0]!.posted).toHaveLength(1);
    expect({ ...reply, id: 0 }).toEqual(runBotRequest({ ...req, id: 0 }));
  });

  it('a worker that crashes has its pending requests answered in-thread, and is not used again', async () => {
    FakeWorker.instances = [];
    const runner = new BotRunner(() => new FakeWorker() as unknown as Worker);
    expect(runner.offThread).toBe(true);
    const worker = FakeWorker.instances[0]!;
    worker.hold = true;
    const pending = runner.choose(req);
    worker.crash();
    expect(worker.terminated).toBe(true);
    expect(await pending).toMatchObject({ ok: true });
    expect(runner.offThread).toBe(false);
    expect(runner.choose(req) instanceof Promise).toBe(false);
  });

  it('keeps the Strategist\'s reasoning per seat for the peek', async () => {
    const runner = new BotRunner(null);
    const s = dealHand(hearts, makeMatch(hearts), mulberry32(2));
    let played = s;
    // Past the pass, into the first trick.
    while (played.phase.kind === 'passing') {
      const r = runner.choose({ strategyId: 'tactician', defId: 'hearts', state: played, seat: actor(played), rngState: 1 }) as BotReply;
      if (!r.ok || !r.move) throw new Error('pass stalled');
      played = applyMove(hearts, played, r.move);
    }
    const seat = actor(played);
    runner.choose({ strategyId: 'strategist', defId: 'hearts', state: played, seat, rngState: 3 });
    expect(botReasoning(seat)?.handNumber).toBe(played.handNumber);
  });
});

describe('useMatch through a Worker (E9)', () => {
  const BOTS4 = ['tactician', 'tactician', 'tactician', 'tactician'] as const;

  it('plays a full trick with every decision made in the worker', async () => {
    FakeWorker.instances = [];
    vi.stubGlobal('Worker', FakeWorker);
    vi.useFakeTimers();
    const { result } = renderHook(() => useMatch({ def: whist, seats: BOTS4, seed: 5, botSpeed: 'fast' }));
    for (let i = 0; i < 20 && result.current.hand.completedTricks.length === 0; i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(500);
      });
    }
    expect(result.current.hand.completedTricks).toHaveLength(1);
    expect(FakeWorker.instances).toHaveLength(1);
    expect(FakeWorker.instances[0]!.posted.length).toBeGreaterThanOrEqual(4);
  });

  it('drops an answer that arrives after the table was reset', async () => {
    FakeWorker.instances = [];
    vi.stubGlobal('Worker', FakeWorker);
    vi.useFakeTimers();
    const onBotMove = vi.fn();
    const { result } = renderHook(() => useMatch({ def: whist, seats: BOTS4, seed: 5, botSpeed: 'fast', onBotMove }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    const worker = FakeWorker.instances[0]!;
    worker.hold = true;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500); // the first bot turn is asked for, and held
    });
    expect(worker.posted.length).toBeGreaterThanOrEqual(1);
    const moves = onBotMove.mock.calls.length;
    act(() => result.current.reset({ seed: 9 }));
    const fresh = result.current.hand;
    await act(async () => {
      await worker.release();
    });
    // The held answer was for the old deal: nothing applied, no bot move reported.
    expect(result.current.hand).toBe(fresh);
    expect(onBotMove.mock.calls.length).toBe(moves);
  });
});
