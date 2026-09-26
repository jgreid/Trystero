// One bot decision for whatever phase the hand is in — the dispatch every
// driver shares (the local UI loop in-thread, the UI's bot Web Worker).

import { fallbackBid, type Card, type HandState, type Move } from '../core/types.js';
import { randomCall } from './random.js';
import type { BotContext, BotStrategy } from './types.js';

/** The move `strategy` makes for `ctx.seat` in `state`, or null in `scoring`. May throw. */
export function chooseMoveForPhase(strategy: BotStrategy, ctx: BotContext, state: HandState): Move | null {
  if (state.phase.kind === 'bidding') {
    // A strategy without chooseBid falls back to the shared hook-aware default
    // (0, or 1 when the hook forbids 0) — matching the simulator and LocalClient
    // drivers — instead of throwing uncaught inside the bot-turn timer.
    const bid = strategy.chooseBid ? strategy.chooseBid(ctx) : fallbackBid(state.phase.hookForbidden);
    return { kind: 'bid', seat: ctx.seat, bid };
  }
  if (state.phase.kind === 'auction') {
    const call = strategy.chooseCall ? strategy.chooseCall(ctx) : randomCall(ctx);
    return { kind: 'call', seat: ctx.seat, call };
  }
  if (state.phase.kind === 'passing') {
    if (!strategy.choosePass) {
      throw new Error(`bot ${strategy.id} can't pass but the phase is passing`);
    }
    const cards = strategy.choosePass(ctx);
    return { kind: 'passSelect', seat: ctx.seat, cards };
  }
  if (state.phase.kind === 'playing') {
    const card: Card = strategy.chooseCard(ctx);
    return { kind: 'play', seat: ctx.seat, card };
  }
  return null;
}
