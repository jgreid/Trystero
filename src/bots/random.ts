// Random bot. Uniformly picks a legal card, uniform bid, uniform pass selection.
// Baseline. Useful as a sanity opponent and as a fallback rollout policy.

import type { Call, Card, GameDef, HandState, PRNG, SeatIndex, Strain } from '../core/types.js';
import { teamOf } from '../core/types.js';
import type { BotContext, BotStrategy } from './types.js';

export function randomChooseCard({ state, def, seat, rng }: BotContext): Card {
  const legal = def.legalMoves(state, seat);
  if (legal.length === 0) throw new Error('random: no legal cards');
  const idx = rng.nextInt(legal.length);
  return legal[idx]!;
}

export function randomBid({ state, def, rng }: BotContext): number {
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

export function randomPass({ state, def, seat, rng }: BotContext): readonly Card[] {
  const passSize = def.passing?.passSize ?? 0;
  const hand = [...(state.hands[seat] ?? [])];
  const picks: Card[] = [];
  for (let i = 0; i < passSize; i++) {
    const idx = rng.nextInt(hand.length);
    picks.push(hand.splice(idx, 1)[0] as Card);
  }
  return picks;
}

const ALL_STRAINS: readonly Strain[] = ['clubs', 'diamonds', 'hearts', 'spades', 'notrump'];
const ALL_LEVELS = [1, 2, 3, 4, 5, 6, 7] as const;

/**
 * Bridge: pick a uniform LEGAL auction call. Enumerates every candidate call
 * (pass / double / redouble / 35 bids) and filters via the def's auction
 * protocol — so it stays independent of the auction module's internals and
 * works as the baseline / rollout / fallback call policy. Pass is always legal,
 * so the legal set is never empty.
 */
export function randomCall({ state, def, seat, rng }: BotContext): Call {
  if (state.phase.kind !== 'auction') throw new Error('randomCall: not in auction phase');
  if (!def.auction || !def.partnerships) throw new Error('randomCall: game has no auction/partnerships');
  const phase = state.phase;
  const side = teamOf(def.partnerships, seat);
  const candidates: Call[] = [{ kind: 'pass' }, { kind: 'double' }, { kind: 'redouble' }];
  for (const level of ALL_LEVELS) {
    for (const strain of ALL_STRAINS) candidates.push({ kind: 'bid', level, strain });
  }
  const legal = candidates.filter((c) => def.auction!.isLegalCall(phase, c, side));
  if (legal.length === 0) return { kind: 'pass' };
  return legal[rng.nextInt(legal.length)]!;
}

export const randomBot: BotStrategy = {
  id: 'random',
  name: 'Random',
  chooseCard: randomChooseCard,
  chooseBid: randomBid,
  choosePass: randomPass,
  chooseCall: randomCall,
};

// Internal use: pickRandomLegal for rollout policies / smoke harnesses.
export function pickRandomLegal(
  ctx: { state: HandState; def: GameDef; seat: SeatIndex; rng: PRNG },
): Card {
  return randomChooseCard(ctx as BotContext);
}
