// Tactician — memory-aware rule-based bot.
//
// Dispatches on the def's `tacticianStyle`:
//   suitPointsSecond → Sloppy Seconds: lead/follow tuned for second-place credit
//   trickMaximize    → Whist / Oh Hell / Wizard: maximize tricks, mind trumps
//   pointAvoidance   → Hearts: minimize points taken, dump Q♠
//
// The SS per-card scoring is in `modules/ssScoring.ts` so Saboteur can reuse it.

import type {
  Card,
  HandState,
  Play,
  SeatIndex,
  Suit,
} from '../core/types.js';
import { STANDARD_SUITS } from '../core/types.js';
import { computeTableMemory, voidCount } from '../modules/memory.js';
import { wouldWin } from '../modules/trickWinner.js';
import {
  argByScore,
  ssFollowScore,
  ssLeadScore,
} from '../modules/ssScoring.js';
import type { BotContext, BotStrategy } from './types.js';
import { randomBot } from './random.js';

type Mem = ReturnType<typeof computeTableMemory>;

const activeTrickPlays = (state: HandState): readonly Play[] =>
  state.phase.kind === 'playing' ? state.phase.trick.plays : [];

// ─── Style 2: Trick-maximize (Whist / Oh Hell / Wizard) ─────────────────────

export function trickMaximizeChoose(
  state: HandState,
  seat: SeatIndex,
  legal: readonly Card[],
  mem: Mem,
): Card {
  if (legal.length === 1) return legal[0]!;
  const trumpSuit = state.trump.suit;
  const myTrumpCount = trumpSuit
    ? (state.hands[seat] ?? []).filter((c) => c.suit === trumpSuit).length
    : 0;
  const trumpsElsewhere = Math.max(0, mem.trumpRemaining - myTrumpCount);

  const plays = activeTrickPlays(state);

  if (plays.length === 0) {
    const nonTrump = legal.filter((c) => c.suit !== trumpSuit);
    if (nonTrump.length === 0) return [...legal].sort((a, b) => a.rank - b.rank)[0]!;

    const liveScore: Partial<Record<Suit, number>> = {};
    for (const suit of STANDARD_SUITS) {
      if (suit === trumpSuit) continue;
      liveScore[suit] = voidCount(mem, suit, seat);
    }
    const suits = [...new Set(nonTrump.map((c) => c.suit))].sort(
      (a, b) => (liveScore[a] ?? 0) - (liveScore[b] ?? 0),
    );
    const targetSuit = suits[0]!;
    const candidates = nonTrump.filter((c) => c.suit === targetSuit);
    if (trumpsElsewhere === 0) {
      return [...candidates].sort((a, b) => b.rank - a.rank)[0]!;
    }
    return [...candidates].sort((a, b) => a.rank - b.rank)[0]!;
  }

  if (state.phase.kind !== 'playing') return legal[0]!;
  const trick = state.phase.trick;
  const winners = legal.filter((c) => wouldWin(c, trick, trumpSuit));
  if (winners.length > 0) {
    const remainingAfter = 4 - plays.length - 1;
    if (remainingAfter > 0 && trumpsElsewhere > 0) {
      const trumpWinners = winners.filter((c) => c.suit === trumpSuit);
      if (trumpWinners.length > 0) return [...trumpWinners].sort((a, b) => a.rank - b.rank)[0]!;
      return [...winners].sort((a, b) => a.rank - b.rank)[0]!;
    }
    return [...winners].sort((a, b) => a.rank - b.rank)[0]!;
  }
  const nonTrumpLegal = legal.filter((c) => c.suit !== trumpSuit);
  const pool = nonTrumpLegal.length > 0 ? nonTrumpLegal : legal;
  return [...pool].sort((a, b) => a.rank - b.rank)[0]!;
}

// ─── Style 3: Hearts (point avoidance) ──────────────────────────────────────

const heartsPointsOf = (card: Card): number => {
  if (card.suit === 'hearts') return 1;
  if (card.suit === 'spades' && card.rank === 12) return 13;
  return 0;
};

export function pointAvoidanceChoose(
  state: HandState,
  seat: SeatIndex,
  legal: readonly Card[],
): Card {
  if (legal.length === 1) return legal[0]!;
  if (state.phase.kind !== 'playing') return legal[0]!;
  const trick = state.phase.trick;
  const plays = trick.plays;

  if (plays.length === 0) {
    const nonHearts = legal.filter((c) => c.suit !== 'hearts');
    const pool = nonHearts.length > 0 ? nonHearts : legal;
    const safe = pool.filter((c) => !(c.suit === 'spades' && c.rank === 12));
    const final = safe.length > 0 ? safe : pool;
    return [...final].sort((a, b) => a.rank - b.rank)[0]!;
  }

  const trickDanger = plays.reduce((s, p) => s + heartsPointsOf(p.card), 0);
  const winners = legal.filter((c) => wouldWin(c, trick, null));
  const losers = legal.filter((c) => !wouldWin(c, trick, null));

  const queen = legal.find((c) => c.suit === 'spades' && c.rank === 12);
  if (queen) {
    if (trick.leadSuit === 'spades' && !wouldWin(queen, trick, null)) return queen;
    if (trick.leadSuit !== 'spades' && losers.some((c) => c.id === queen.id)) return queen;
  }

  const isLast = plays.length === 3;
  if (trickDanger > 0) {
    if (losers.length > 0) {
      const sorted = [...losers].sort((a, b) => {
        const pa = heartsPointsOf(a);
        const pb = heartsPointsOf(b);
        if (pa !== pb) return pa - pb;
        return b.rank - a.rank;
      });
      return sorted[0]!;
    }
    return [...winners].sort((a, b) => a.rank - b.rank)[0]!;
  }
  if (isLast && winners.length > 0) {
    return [...winners].sort((a, b) => a.rank - b.rank)[0]!;
  }
  if (losers.length > 0) {
    return [...losers].sort((a, b) => b.rank - a.rank)[0]!;
  }
  return [...winners].sort((a, b) => a.rank - b.rank)[0]!;
}

// ─── Dispatcher ─────────────────────────────────────────────────────────────

function tacticianChooseCard(ctx: BotContext): Card {
  const { state, def, seat } = ctx;
  const legal = def.legalMoves(state, seat);
  if (legal.length === 0) throw new Error('tactician: no legal moves');
  if (legal.length === 1) return legal[0]!;
  const mem = computeTableMemory(state);
  switch (def.botHints.tacticianStyle) {
    case 'suitPointsSecond': {
      const trumpSuit = state.trump.suit;
      const plays = activeTrickPlays(state);
      const isLeading = plays.length === 0 || (state.phase.kind === 'playing' && state.phase.trick.leadSuit === null);
      const scoreCtx = { state, seat, trumpSuit, mem };
      const scorer = isLeading
        ? (c: Card) => ssLeadScore(c, scoreCtx)
        : (c: Card) => ssFollowScore(c, scoreCtx);
      return argByScore(legal, scorer, 'max');
    }
    case 'trickMaximize':
      return trickMaximizeChoose(state, seat, legal, mem);
    case 'pointAvoidance':
      return pointAvoidanceChoose(state, seat, legal);
  }
}

// ─── Bid heuristic ──────────────────────────────────────────────────────────

function tacticianBid(ctx: BotContext): number {
  const { state, def, seat } = ctx;
  const hand = state.hands[seat] ?? [];
  const trumpSuit = state.trump.suit;
  let expected = 0;
  for (const c of hand) {
    if (c.suit === 'wizard') {
      expected += 1.0;
    } else if (c.suit === 'jester') {
      // guaranteed loser; contributes 0
    } else if (c.suit === trumpSuit) {
      if (c.rank === 14) expected += 1.0;
      else if (c.rank === 13) expected += 0.85;
      else if (c.rank === 12) expected += 0.65;
      else if (c.rank === 11) expected += 0.45;
      else if (c.rank === 10) expected += 0.25;
      else expected += 0.10;
    } else {
      if (c.rank === 14) expected += 0.75;
      else if (c.rank === 13) expected += 0.40;
      else if (c.rank === 12) expected += 0.15;
    }
  }
  let bid = Math.round(expected);
  const handSize = (state.hands[seat] ?? []).length;
  const maxBid = def.bidding?.maxBid(handSize) ?? handSize;
  bid = Math.max(0, Math.min(maxBid, bid));
  if (state.phase.kind === 'bidding' && state.phase.hookForbidden === bid) {
    bid = bid > 0 ? bid - 1 : bid + 1;
  }
  return bid;
}

// ─── Pass heuristic (Hearts) ────────────────────────────────────────────────

function tacticianPass(ctx: BotContext): readonly Card[] {
  const { state, def, seat } = ctx;
  const passSize = def.passing?.passSize ?? 3;
  const hand = [...(state.hands[seat] ?? [])];
  const picks: Card[] = [];

  const take = (card: Card) => {
    picks.push(card);
    const idx = hand.findIndex((c) => c.id === card.id);
    if (idx >= 0) hand.splice(idx, 1);
  };

  const aceOfSpades = hand.find((c) => c.suit === 'spades' && c.rank === 14);
  if (aceOfSpades) take(aceOfSpades);
  const kingOfSpades = hand.find((c) => c.suit === 'spades' && c.rank === 13);
  if (kingOfSpades) take(kingOfSpades);
  const aceOfHearts = hand.find((c) => c.suit === 'hearts' && c.rank === 14);
  if (aceOfHearts) take(aceOfHearts);

  const queenOfSpades = hand.find((c) => c.suit === 'spades' && c.rank === 12);
  if (picks.length < passSize && queenOfSpades) {
    const lowerSpades = hand.filter((c) => c.suit === 'spades' && c.rank < 12).length;
    if (lowerSpades <= 2) take(queenOfSpades);
  }

  while (picks.length < passSize && hand.length > 0) {
    const bySuit = new Map<Suit, Card[]>();
    for (const c of hand) {
      if (!bySuit.has(c.suit)) bySuit.set(c.suit, []);
      bySuit.get(c.suit)!.push(c);
    }
    const sortedSuits = [...bySuit.entries()].sort((a, b) => a[1].length - b[1].length);
    const target = sortedSuits[0]?.[1] ?? [];
    const highest = [...target].sort((a, b) => b.rank - a.rank)[0];
    if (!highest) break;
    take(highest);
  }

  if (picks.length < passSize) {
    return randomBot.choosePass!(ctx);
  }
  return picks;
}

export const tacticianBot: BotStrategy = {
  id: 'tactician',
  name: 'Tactician',
  chooseCard: tacticianChooseCard,
  chooseBid: tacticianBid,
  choosePass: tacticianPass,
};
