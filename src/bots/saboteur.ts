// Saboteur — adversarial floor.
//
// Game-aware "deliberately bad" bot:
//   - Sloppy Seconds: argmin of Tactician's per-card score (Tactician picks
//     the best; Saboteur picks the worst). v3.0 used the base scoring without
//     memory adjustments — we preserve that distinction (mem omitted).
//   - Trick-maximize games: always play the lowest-rank legal card. The
//     trick-maximize Tactician has hard-coded "win cheaply / slough lowest"
//     logic, not a per-card scorer; inverting it cleanly means going low.
//   - Hearts: greedy point-taker. The inverse of pointAvoidance.
//
// Bid: deliberately wrong. We bid an extreme value far from the heuristic
// estimate to maximize miss probability.

import type { Card } from '../core/types.js';
import { argByScore, ssFollowScore, ssLeadScore } from '../modules/ssScoring.js';
import { wouldWin } from '../modules/trickWinner.js';
import type { BotContext, BotStrategy } from './types.js';
import { randomBot } from './random.js';

function saboteurChooseCard(ctx: BotContext): Card {
  const { state, def, seat } = ctx;
  const legal = def.legalMoves(state, seat);
  if (legal.length === 0) throw new Error('saboteur: no legal moves');
  if (legal.length === 1) return legal[0]!;

  switch (def.botHints.tacticianStyle) {
    case 'suitPointsSecond': {
      const trumpSuit = state.trump.suit;
      const isLeading =
        state.phase.kind === 'playing' && state.phase.trick.plays.length === 0;
      const scoreCtx = { state, seat, trumpSuit };
      const scorer = isLeading
        ? (c: Card) => ssLeadScore(c, scoreCtx)
        : (c: Card) => ssFollowScore(c, scoreCtx);
      return argByScore(legal, scorer, 'min');
    }
    case 'trickMaximize':
      // Always the lowest rank — matches v3.0's whistSaboteurChoose.
      return [...legal].sort((a, b) => a.rank - b.rank)[0]!;
    case 'pointAvoidance':
      return heartsSaboteurChoose(ctx);
  }
}

function heartsSaboteurChoose(ctx: BotContext): Card {
  const { state, def, seat } = ctx;
  const legal = def.legalMoves(state, seat);
  if (legal.length === 1) return legal[0]!;
  if (state.phase.kind !== 'playing') return legal[0]!;
  const trick = state.phase.trick;
  if (trick.plays.length === 0) {
    // Lead high; prefer hearts to start fights.
    const hearts = legal.filter((c) => c.suit === 'hearts');
    const pool = hearts.length > 0 ? hearts : legal;
    return [...pool].sort((a, b) => b.rank - a.rank)[0]!;
  }
  const winners = legal.filter((c) => wouldWin(c, trick, null));
  if (winners.length > 0) {
    // Greedy: take with the highest winner.
    return [...winners].sort((a, b) => b.rank - a.rank)[0]!;
  }
  return [...legal].sort((a, b) => b.rank - a.rank)[0]!;
}

function saboteurBid(ctx: BotContext): number {
  const { state, def } = ctx;
  const seat = state.phase.kind === 'bidding' ? state.phase.bidder : (0 as 0 | 1 | 2 | 3);
  const handSize = state.hands[seat].length;
  const maxBid = def.bidding?.maxBid(handSize) ?? handSize;
  // Pick the extreme furthest from a reasonable estimate (~handSize/4).
  const reasonable = handSize / 4;
  let bid = reasonable < maxBid / 2 ? maxBid : 0;
  if (state.phase.kind === 'bidding' && state.phase.hookForbidden === bid) {
    bid = bid === 0 ? 1 : bid - 1;
  }
  return Math.max(0, Math.min(maxBid, bid));
}

function saboteurPass(ctx: BotContext): readonly Card[] {
  // Hearts saboteur pass: dump LOW cards (the inverse of Tactician's
  // dump-high strategy). v3.0 reverted this to Tactician's choice after FE-3
  // showed inverse-pass accidentally enables shoot-the-moon. We mirror that
  // decision: Saboteur passes Tactician-style for Hearts (the personality
  // lives in chooseCard, not passing).
  const passSize = ctx.def.passing?.passSize ?? 3;
  const hand = [...(ctx.state.hands[ctx.seat] ?? [])];
  if (hand.length < passSize) return randomBot.choosePass!(ctx);
  // Take the 3 cards most likely to make opponents miserable: high spades and
  // high hearts. (Identical to Tactician's logic — see FE-3 in PROJECT.md.)
  const sorted = [...hand].sort((a, b) => {
    const danger = (c: Card): number => {
      if (c.suit === 'spades' && c.rank >= 12) return 100 + c.rank;
      if (c.suit === 'hearts' && c.rank >= 13) return 50 + c.rank;
      return c.rank;
    };
    return danger(b) - danger(a);
  });
  return sorted.slice(0, passSize);
}

export const saboteurBot: BotStrategy = {
  id: 'saboteur',
  name: 'Saboteur',
  chooseCard: saboteurChooseCard,
  chooseBid: saboteurBid,
  choosePass: saboteurPass,
};
