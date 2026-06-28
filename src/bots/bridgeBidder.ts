// A deliberately simple, SANE Bridge bidder (STAGE6_BRIDGE_PLAN.md D6).
//
// v1's use case is four humans playing online with bots filling empty seats, so
// the bar is "legal + not insane," not expert. The policy: open a reasonable
// 1-level contract on opening values, make at most one conservative response or
// overcall, and otherwise pass. Every player bids a real bid at most once, so
// the auction terminates quickly and contracts stay low/sane. Every returned
// call is validated against the legal set; anything questionable degrades to a
// pass.

import type { Call, Card, Partnerships, StandardSuit } from '../core/types.js';
import { STANDARD_SUITS, teamOf } from '../core/types.js';
import type { BotContext } from './types.js';
import { isLegalCall, legalCalls } from '../modules/auction.js';

const HCP: Record<number, number> = { 14: 4, 13: 3, 12: 2, 11: 1 };

export function highCardPoints(hand: readonly Card[]): number {
  return hand.reduce((s, c) => s + (HCP[c.rank] ?? 0), 0);
}

const lengthIn = (hand: readonly Card[], suit: StandardSuit): number =>
  hand.filter((c) => c.suit === suit).length;

/** Balanced ≈ no void/singleton and no suit longer than five. */
function isBalanced(hand: readonly Card[]): boolean {
  return STANDARD_SUITS.every((s) => {
    const n = lengthIn(hand, s);
    return n >= 2 && n <= 5;
  });
}

/** Longest suit, ties broken by the standard rank order (higher suit wins). */
function longestSuit(hand: readonly Card[]): StandardSuit {
  let best: StandardSuit = 'clubs';
  let bestLen = -1;
  for (const s of STANDARD_SUITS) {
    const n = lengthIn(hand, s);
    if (n >= bestLen) {
      bestLen = n;
      best = s;
    }
  }
  return best;
}

const PARTNERSHIPS: Partnerships = [[0, 2], [1, 3]];

/**
 * Choose an auction call. Reads the auction off ctx.state.phase; returns a legal
 * call (pass on anything uncertain).
 */
export function bridgeBidder(ctx: BotContext): Call {
  const { state, seat, def } = ctx;
  if (state.phase.kind !== 'auction') return { kind: 'pass' };
  const phase = state.phase;
  const partnerships = def.partnerships ?? PARTNERSHIPS;
  const mySide = teamOf(partnerships, seat);
  const hand = state.hands[seat];
  const hcp = highCardPoints(hand);

  const legal = (call: Call): boolean => isLegalCall(phase, call, mySide, partnerships);
  const safe = (call: Call): Call => (legal(call) ? call : { kind: 'pass' });
  const iHaveBid = phase.calls.some((c) => c.seat === seat && c.call.kind === 'bid');

  // ── Opening: no real bid has been made yet ──────────────────────────────
  if (phase.standingBid === null) {
    if (isBalanced(hand) && hcp >= 15 && hcp <= 17) return safe({ kind: 'bid', level: 1, strain: 'notrump' });
    if (hcp >= 13) return safe({ kind: 'bid', level: 1, strain: longestSuit(hand) });
    return { kind: 'pass' };
  }

  // Already a standing bid. Bid a real call at most once more.
  if (iHaveBid) return { kind: 'pass' };
  const sb = phase.standingBid;
  const sbSide = teamOf(partnerships, sb.by);

  if (sbSide === mySide) {
    // Partner owns the contract: a single conservative raise of a suit with a fit.
    if (sb.strain !== 'notrump' && hcp >= 6 && lengthIn(hand, sb.strain as StandardSuit) >= 3 && sb.level < 4) {
      const raise: Call = { kind: 'bid', level: ((sb.level + 1) as 1 | 2 | 3 | 4 | 5 | 6 | 7), strain: sb.strain };
      return safe(raise);
    }
    return { kind: 'pass' };
  }

  // Opponents own the contract: one cheap overcall of our longest suit on opening values.
  if (hcp >= 12) {
    const suit = longestSuit(hand);
    const cheapest = legalCalls(phase, mySide, partnerships).find(
      (c): c is Extract<Call, { kind: 'bid' }> => c.kind === 'bid' && c.strain === suit,
    );
    if (cheapest && cheapest.level <= 2) return cheapest;
  }
  return { kind: 'pass' };
}
