// Random bot. Uniformly picks a legal card, uniform bid, uniform pass selection.
// Baseline. Useful as a sanity opponent and as a fallback rollout policy.

import type { Card, SeatIndex } from '../core/types.js';
import type { BotContext, BotStrategy } from './types.js';

function randomLegalCard({ state, def, seat, rng }: BotContext): Card {
  const legal = def.legalMoves(state, seat);
  if (legal.length === 0) throw new Error('random: no legal cards');
  const idx = rng.nextInt(legal.length);
  return legal[idx]!;
}

function randomBid({ state, def, rng }: BotContext): number {
  const seat = state.phase.kind === 'bidding' ? state.phase.bidder : (0 as 0 | 1 | 2 | 3);
  const handSize = state.hands[seat].length;
  const max = def.bidding?.maxBid(handSize) ?? handSize;
  // Pick uniformly from legal bids, respecting the hook rule.
  const hookForbidden =
    state.phase.kind === 'bidding' ? state.phase.hookForbidden : null;
  if (hookForbidden === null) return rng.nextInt(max + 1);
  // Pick from {0..max} \ {hookForbidden}: max legal bids = max (one removed).
  const pick = rng.nextInt(max);
  return pick >= hookForbidden ? pick + 1 : pick;
}

function randomPass({ state, def, seat, rng }: BotContext): readonly Card[] {
  const passSize = def.passing?.passSize ?? 0;
  const hand = [...(state.hands[seat] ?? [])];
  const picks: Card[] = [];
  for (let i = 0; i < passSize; i++) {
    const idx = rng.nextInt(hand.length);
    picks.push(hand.splice(idx, 1)[0] as Card);
  }
  return picks;
}

export const randomBot: BotStrategy = {
  id: 'random',
  name: 'Random',
  chooseCard: randomLegalCard,
  chooseBid: randomBid,
  choosePass: randomPass,
};

// Internal use: pickRandomLegal for rollout policies / smoke harnesses.
export function pickRandomLegal(
  ctx: { state: import('../core/types.js').HandState; def: import('../core/types.js').GameDef; seat: SeatIndex; rng: import('../core/types.js').PRNG },
): Card {
  return randomLegalCard(ctx as BotContext);
}
