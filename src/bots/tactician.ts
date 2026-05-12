// Tactician — memory-aware rule-based bot.
//
// One implementation that dispatches on the def's `tacticianStyle`:
//   suitPointsSecond → Sloppy Seconds: lead/follow tuned for second-place credit
//   trickMaximize    → Whist / Oh Hell / Wizard: maximize tricks, mind trumps
//   pointAvoidance   → Hearts: minimize points taken, dump Q♠
//
// This replaces the v3.0 trio of heuristicChoose / whistTacticianChoose /
// heartsTacticianChoose. The shared code (memory consultation, legal-move
// dispatch, position counting) is written once.

import type {
  Card,
  HandState,
  Play,
  SeatIndex,
  Suit,
} from '../core/types.js';
import { cardPoints, STANDARD_SUITS, isStandardSuit } from '../core/types.js';
import { computeTableMemory, voidCount } from '../modules/memory.js';
import { wouldWin } from '../modules/trickWinner.js';
import type { BotContext, BotStrategy } from './types.js';
import { randomBot } from './random.js';

type Mem = ReturnType<typeof computeTableMemory>;

// ─── Shared helpers ─────────────────────────────────────────────────────────

function pointsTakenInSuit(wonCards: readonly Card[], suit: Suit): number {
  return wonCards.filter((c) => c.suit === suit).reduce((s, c) => s + cardPoints(c.rank), 0);
}

/** How many seats are strictly ahead of `seat` in suit-points captured for `suit`. */
function rankBehindInSuit(
  state: HandState,
  seat: SeatIndex,
  suit: Suit,
): number {
  const mine = pointsTakenInSuit(state.wonCards[seat] ?? [], suit);
  let ahead = 0;
  for (let i = 0 as SeatIndex; i < 4; i = ((i + 1) as SeatIndex)) {
    if (i === seat) continue;
    if (pointsTakenInSuit(state.wonCards[i] ?? [], suit) > mine) ahead++;
  }
  return ahead;
}

function activeTrickPlays(state: HandState): readonly Play[] {
  return state.phase.kind === 'playing' ? state.phase.trick.plays : [];
}

function leadSuit(state: HandState): Suit | null {
  return state.phase.kind === 'playing' ? state.phase.trick.leadSuit : null;
}

// ─── Style 1: Sloppy Seconds (second-place credit) ──────────────────────────

function ssChooseLead(
  state: HandState,
  seat: SeatIndex,
  legal: readonly Card[],
  mem: Mem,
): Card {
  const trumpSuit = state.trump.suit;
  let best = legal[0]!;
  let bestScore = -Infinity;
  for (const card of legal) {
    let s = 0;
    const myRank = rankBehindInSuit(state, seat, card.suit);
    const myPts = pointsTakenInSuit(state.wonCards[seat] ?? [], card.suit);
    if (myRank === 0 && myPts > 0) s -= 50;
    if (myRank >= 2) s += 5;
    s -= card.rank * 0.8;
    if (trumpSuit === card.suit) s -= 15;
    const suitCount = (state.hands[seat] ?? []).filter((c) => c.suit === card.suit).length;
    s += suitCount * 0.5;

    if (isStandardSuit(card.suit)) {
      const voids = voidCount(mem, card.suit, seat);
      if (myRank >= 2) s += voids * 3;
      else if (myRank === 0) s -= voids * 2;
      const myTrumpCount = trumpSuit
        ? (state.hands[seat] ?? []).filter((c) => c.suit === trumpSuit).length
        : 0;
      const trumpsElsewhere = Math.max(0, mem.trumpRemaining - myTrumpCount);
      if (trumpsElsewhere === 0 && trumpSuit && card.suit !== trumpSuit) {
        s += card.rank * 0.4;
      }
      if (mem.remainingPointsBySuit[card.suit] < 20) s -= 2;
    }

    if (s > bestScore) {
      bestScore = s;
      best = card;
    }
  }
  return best;
}

function ssChooseFollow(
  state: HandState,
  seat: SeatIndex,
  legal: readonly Card[],
  mem: Mem,
): Card {
  if (state.phase.kind !== 'playing') return legal[0]!;
  const trick = state.phase.trick;
  const trumpSuit = state.trump.suit;
  const lead = trick.leadSuit;
  if (!lead) return legal[0]!;

  const trickValue = trick.plays.reduce((s, p) => s + cardPoints(p.card.rank), 0);
  const myRankInLead = rankBehindInSuit(state, seat, lead);
  const myPtsInLead = pointsTakenInSuit(state.wonCards[seat] ?? [], lead);
  const canFollow = legal[0]?.suit === lead;

  let best = legal[0]!;
  let bestScore = -Infinity;
  for (const card of legal) {
    let s = 0;
    const wins = wouldWin(card, trick, trumpSuit);

    if (canFollow) {
      if (myRankInLead === 0 && myPtsInLead > 0) {
        if (wins) s -= 30;
        s -= card.rank * 1.5;
      } else if (myRankInLead >= 2) {
        if (wins) s += 25 + trickValue * 0.5;
        else s -= card.rank * 0.5;
      } else {
        if (wins && trickValue >= 8) s += 10;
        s -= Math.abs(card.rank - 7);
      }
    } else {
      if (trumpSuit && card.suit === trumpSuit) {
        if (myRankInLead >= 2 && trickValue >= 8) s += 30 + trickValue * 0.3;
        else s -= 25 - card.rank * 0.5;
      } else {
        const dRank = rankBehindInSuit(state, seat, card.suit);
        const dPts = pointsTakenInSuit(state.wonCards[seat] ?? [], card.suit);
        if (dRank === 0 && dPts > 0) s += 15 + card.rank * 0.7;
        else s -= card.rank * 0.5;
      }
    }

    if (!canFollow && card.suit !== trumpSuit && isStandardSuit(card.suit)) {
      const voids = voidCount(mem, card.suit, seat);
      if (voids >= 2) s += card.rank * 0.3;
    }
    if (wins && trumpSuit && card.suit === trumpSuit) {
      const myTrumpCount = legal.filter((c) => c.suit === trumpSuit).length;
      const trumpsElsewhere = Math.max(0, mem.trumpRemaining - myTrumpCount);
      if (trumpsElsewhere === 0 && myRankInLead >= 2) s += 8;
    }

    if (s > bestScore) {
      bestScore = s;
      best = card;
    }
  }
  return best;
}

// ─── Style 2: Trick-maximize (Whist / Oh Hell / Wizard) ─────────────────────

function trickMaximizeChoose(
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
    // LEADING.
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
      // No trump threat — lead high.
      return [...candidates].sort((a, b) => b.rank - a.rank)[0]!;
    }
    // Trump threatens — lead low.
    return [...candidates].sort((a, b) => a.rank - b.rank)[0]!;
  }

  // FOLLOWING.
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

function heartsPointsOf(card: Card): number {
  if (card.suit === 'hearts') return 1;
  if (card.suit === 'spades' && card.rank === 12) return 13;
  return 0;
}

function pointAvoidanceChoose(
  state: HandState,
  seat: SeatIndex,
  legal: readonly Card[],
): Card {
  if (legal.length === 1) return legal[0]!;
  if (state.phase.kind !== 'playing') return legal[0]!;
  const trick = state.phase.trick;
  const plays = trick.plays;

  if (plays.length === 0) {
    // LEADING.
    const nonHearts = legal.filter((c) => c.suit !== 'hearts');
    const pool = nonHearts.length > 0 ? nonHearts : legal;
    const safe = pool.filter((c) => !(c.suit === 'spades' && c.rank === 12));
    const final = safe.length > 0 ? safe : pool;
    return [...final].sort((a, b) => a.rank - b.rank)[0]!;
  }

  const trickDanger = plays.reduce((s, p) => s + heartsPointsOf(p.card), 0);
  const winners = legal.filter((c) => wouldWin(c, trick, null));
  const losers = legal.filter((c) => !wouldWin(c, trick, null));

  // Q♠ unloading: if a spade trick is live and we wouldn't win, drop the queen.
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
  switch (def.tacticianStyle) {
    case 'suitPointsSecond': {
      const plays = activeTrickPlays(state);
      if (plays.length === 0 || leadSuit(state) === null) return ssChooseLead(state, seat, legal, mem);
      return ssChooseFollow(state, seat, legal, mem);
    }
    case 'trickMaximize':
      return trickMaximizeChoose(state, seat, legal, mem);
    case 'pointAvoidance':
      return pointAvoidanceChoose(state, seat, legal);
  }
}

// ─── Bid heuristic ──────────────────────────────────────────────────────────
//
// Coarse and deliberately so — proper MC bid optimization (Forecaster's, B6
// fix in Wizard) belongs in the Forecaster port. Tactician's bid is the
// rule-based v1: count "likely winners" (aces, trump high cards, Wizards) and
// dampen by hand size.

function tacticianBid(ctx: BotContext): number {
  const { state, def, seat } = ctx;
  const hand = state.hands[seat] ?? [];
  const trumpSuit = state.trump.suit;
  let expected = 0;
  for (const c of hand) {
    if (c.suit === 'wizard') {
      expected += 1.0; // guaranteed winner
    } else if (c.suit === 'jester') {
      // guaranteed loser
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
  const maxBid = def.bidding?.maxBid(def.handSize) ?? def.handSize;
  bid = Math.max(0, Math.min(maxBid, bid));
  if (state.phase.kind === 'bidding' && state.phase.hookForbidden === bid) {
    bid = bid > 0 ? bid - 1 : bid + 1;
  }
  return bid;
}

// ─── Pass heuristic (Hearts) ────────────────────────────────────────────────
//
// v1 from the original: dump A♠ / K♠ / A♥, then fill with the highest cards
// in the shortest non-target suit (shortening creates voids).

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

  // Q♠ heuristic: pass it only if poorly protected (≤2 spades below it remaining).
  const queenOfSpades = hand.find((c) => c.suit === 'spades' && c.rank === 12);
  if (picks.length < passSize && queenOfSpades) {
    const lowerSpades = hand.filter((c) => c.suit === 'spades' && c.rank < 12).length;
    if (lowerSpades <= 2) take(queenOfSpades);
  }

  // Fill from highest cards in shortest non-trump suit.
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
    // Fallback: random fill so we always meet passSize.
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

// Export internals for tests / Saboteur reuse later.
export const _internals = {
  ssChooseLead,
  ssChooseFollow,
  trickMaximizeChoose,
  pointAvoidanceChoose,
};
