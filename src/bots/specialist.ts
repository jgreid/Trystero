// Specialist — Sloppy Seconds two-suit commitment.
//
// In SS, identifies 2 "target" suits (best length × balance) and biases play
// toward scoring in them: prefers to slough non-targets, prefers to win in
// targets. Drops targets that have become dead (multiple voids + few points
// remaining) so it doesn't commit to uncontestable suits.
//
// Outside SS, the commitment concept doesn't translate — Specialist defers
// to Tactician for Whist / Oh Hell / Wizard / Hearts (matches v3.0).

import type { Card, HandState, SeatIndex, Suit } from '../core/types.js';
import { cardPoints, isStandardSuit, STANDARD_SUITS } from '../core/types.js';
import { computeTableMemory, voidCount } from '../modules/memory.js';
import { nextLeadSuit, wouldWin } from '../modules/trickWinner.js';
import type { BotContext, BotStrategy } from './types.js';
import { tacticianBid, tacticianBot, tacticianCall, tacticianPass } from './tactician.js';

function specialistTargets(hand: readonly Card[]): Suit[] {
  const scores: Partial<Record<Suit, number>> = {};
  for (const suit of STANDARD_SUITS) {
    const cards = hand.filter((c) => c.suit === suit);
    if (cards.length === 0) {
      scores[suit] = -100;
      continue;
    }
    const avg = cards.reduce((s, c) => s + c.rank, 0) / cards.length;
    scores[suit] = cards.length * 2 - Math.abs(avg - 8) * 0.4;
  }
  return [...STANDARD_SUITS].sort((a, b) => (scores[b] ?? 0) - (scores[a] ?? 0)).slice(0, 2);
}

function pointsTakenInSuit(wonCards: readonly Card[], suit: Suit): number {
  return wonCards
    .filter((c) => c.suit === suit)
    .reduce((s, c) => s + cardPoints(c.rank), 0);
}

function rankBehindInSuit(state: HandState, seat: SeatIndex, suit: Suit): number {
  const mine = pointsTakenInSuit(state.wonCards[seat] ?? [], suit);
  let ahead = 0;
  for (let i = 0 as SeatIndex; i < 4; i = ((i + 1) as SeatIndex)) {
    if (i === seat) continue;
    if (pointsTakenInSuit(state.wonCards[i] ?? [], suit) > mine) ahead++;
  }
  return ahead;
}

function ssSpecialistChoose(ctx: BotContext): Card {
  const { state, def, seat } = ctx;
  const legal = def.legalMoves(state, seat);
  if (legal.length <= 1) return legal[0]!;

  const mem = computeTableMemory(state);
  const player = state.hands[seat] ?? [];
  let targets = specialistTargets(player);

  // Drop dead targets: 2+ opponent voids + <30 remaining points = uncontestable.
  const viable = targets.filter((suit) => {
    if (!isStandardSuit(suit)) return false;
    const voids = voidCount(mem, suit, seat);
    const pointsLeft = mem.remainingPointsBySuit[suit];
    return !(voids >= 2 && pointsLeft < 30);
  });
  if (viable.length > 0) targets = viable;

  const trumpSuit = state.trump.suit;
  const trick = state.phase.kind === 'playing' ? state.phase.trick : null;
  const plays = trick?.plays ?? [];

  let best = legal[0]!;
  let bestScore = -Infinity;

  for (const card of legal) {
    let s = 0;
    const isTarget = targets.includes(card.suit);
    const myRank = rankBehindInSuit(state, seat, card.suit);
    const myPts = pointsTakenInSuit(state.wonCards[seat] ?? [], card.suit);

    // wouldWin: probe with the candidate appended.
    const probeTrick = trick
      ? { ...trick, plays }
      : { leadSuit: null, plays: [] as readonly { seat: SeatIndex; card: Card }[] };
    void nextLeadSuit; // re-export hint for future heuristic refinements
    const wins = wouldWin(card, probeTrick, trumpSuit);

    if (plays.length === 0) {
      // LEADING (mirrors Tactician's base lead scoring).
      if (myRank === 0 && myPts > 0) s -= 50;
      if (myRank >= 2) s += 5;
      s -= card.rank * 0.8;
      if (trumpSuit === card.suit) s -= 15;
      const suitCount = player.filter((c) => c.suit === card.suit).length;
      s += suitCount * 0.5;
      // Specialist bias.
      if (!isTarget) s += 4;
      if (!isTarget && isStandardSuit(card.suit)) {
        s += voidCount(mem, card.suit, seat) * 2;
      }
    } else {
      const trickValue = plays.reduce((sum, p) => sum + cardPoints(p.card.rank), 0);
      const lead = trick?.leadSuit ?? null;
      const myRankInLead = lead ? rankBehindInSuit(state, seat, lead) : 0;
      const myPtsInLead = lead ? pointsTakenInSuit(state.wonCards[seat] ?? [], lead) : 0;
      const canFollow = lead !== null && player.some((c) => c.suit === lead);

      if (canFollow && card.suit === lead) {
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

      // Specialist follow biases.
      if (!canFollow && (!trumpSuit || card.suit !== trumpSuit)) {
        if (!isTarget) s += card.rank * 0.4;
        else s -= card.rank * 0.3;
      }
      if (wins && !isTarget && myRank === 0 && myPts > 0) s -= 15;
      if (!canFollow && card.suit !== trumpSuit && !isTarget && isStandardSuit(card.suit)) {
        const voids = voidCount(mem, card.suit, seat);
        if (voids >= 2) s += card.rank * 0.3;
      }
    }

    if (s > bestScore) {
      bestScore = s;
      best = card;
    }
  }
  return best;
}

function specialistChooseCard(ctx: BotContext): Card {
  // Specialist concept is SS-only; defer to Tactician elsewhere.
  if (ctx.def.botHints.tacticianStyle === 'suitPointsSecond') return ssSpecialistChoose(ctx);
  return tacticianBot.chooseCard(ctx);
}

export const specialistBot: BotStrategy = {
  id: 'specialist',
  name: 'Specialist',
  chooseCard: specialistChooseCard,
  chooseBid: tacticianBid,
  choosePass: tacticianPass,
  chooseCall: tacticianCall,
};
