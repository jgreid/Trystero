// A deliberately simple, SANE Bridge bidder (STAGE6_BRIDGE_PLAN.md D6), now
// aware of a handful of basic conventions.
//
// v1's use case is four humans playing online with bots filling empty seats, so
// the bar is "legal + not insane," not expert. The base policy: open a
// reasonable 1-level contract on opening values, make at most one conservative
// response or overcall, and otherwise pass.
//
// Layered on top are three textbook conventions the bots now understand. They
// fire only in their recognised sequences and always degrade to a legal call
// (pass when uncertain), so they can never produce an illegal or runaway
// auction (the engine also caps the auction via the consecutive-pass counter):
//
//   • Weak 2 openings — open 2♦/2♥/2♠ on a good six-card suit with 5–10 HCP
//     (hands too weak to open at the one level).
//   • Stayman — over partner's 1NT, responder bids 2♣ with game interest and a
//     four-card major; opener rebids 2♦/2♥/2♠; responder then places the
//     contract. Implemented for BOTH seats, so a bot uses it as responder AND
//     answers it as opener (e.g. for a human partner who opened 1NT).
//   • Blackwood — a bot responds to partner's 4NT ace-ask with the standard
//     step (5♣ = 0/4, 5♦ = 1, 5♥ = 2, 5♠ = 3 aces). This lets a human (or
//     another bot) drive Blackwood and get an honest ace count back.
//
// These are always on (the bot has no per-match options channel); a settings
// toggle would need a bot-options seam threaded through every call site.

import type { Call, Card, Partnerships, SeatIndex, StandardSuit, Strain } from '../core/types.js';
import { STANDARD_SUITS, teamOf } from '../core/types.js';
import type { BotContext } from './types.js';
import { isLegalCall, legalCalls } from '../modules/auction.js';

type BidCall = Extract<Call, { kind: 'bid' }>;
type Level = BidCall['level'];

const HCP: Record<number, number> = { 14: 4, 13: 3, 12: 2, 11: 1 };
const MAJORS: readonly StandardSuit[] = ['hearts', 'spades'];
/** Suits eligible for a weak-two opening (2♣ is reserved; this bidder has no strong 2♣). */
const WEAK_TWO_SUITS: readonly StandardSuit[] = ['diamonds', 'hearts', 'spades'];

export function highCardPoints(hand: readonly Card[]): number {
  return hand.reduce((s, c) => s + (HCP[c.rank] ?? 0), 0);
}

const lengthIn = (hand: readonly Card[], suit: StandardSuit): number =>
  hand.filter((c) => c.suit === suit).length;

const aceCount = (hand: readonly Card[]): number => hand.filter((c) => c.rank === 14).length;

const hasFourCardMajor = (hand: readonly Card[]): boolean =>
  MAJORS.some((s) => lengthIn(hand, s) >= 4);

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

/** The longest 6+ card weak-two suit (♦/♥/♠), or null. Ties prefer the higher suit. */
function weakTwoSuit(hand: readonly Card[]): StandardSuit | null {
  let best: StandardSuit | null = null;
  let bestLen = 5; // require ≥ 6
  for (const s of WEAK_TWO_SUITS) {
    const n = lengthIn(hand, s);
    if (n >= 6 && n >= bestLen) {
      bestLen = n;
      best = s;
    }
  }
  return best;
}

const PARTNERSHIPS: Partnerships = [[0, 2], [1, 3]];

const isBid = (c: Call): c is BidCall => c.kind === 'bid';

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
  const bid = (level: Level, strain: Strain): Call => safe({ kind: 'bid', level, strain });

  const pair = partnerships[mySide];
  const partnerSeat: SeatIndex = pair[0] === seat ? pair[1] : pair[0];
  const myBids = phase.calls.filter((c) => c.seat === seat && isBid(c.call)).map((c) => c.call as BidCall);
  const partnerBids = phase.calls
    .filter((c) => c.seat === partnerSeat && isBid(c.call))
    .map((c) => c.call as BidCall);
  const myLastBid = myBids.at(-1) ?? null;
  const iHaveBid = myBids.length > 0;
  const sb = phase.standingBid;
  // When partner owns the standing bid, it IS partner's last call — so the
  // sequence checks below read sb directly rather than re-deriving partner's bid.
  // (Inlined as `sb && sb.by === partnerSeat` so TS narrows sb to non-null.)

  // ── Convention continuations ────────────────────────────────────────────
  // Checked before the "bid once, then pass" guard, because conventions are
  // multi-round. Each is tightly gated on its exact sequence and falls through
  // when the shape doesn't match.

  // Blackwood: partner's 4NT is an ace-ask. Answer with the standard step.
  if (sb && sb.by === partnerSeat && sb.level === 4 && sb.strain === 'notrump') {
    const aces = aceCount(hand);
    const step: Strain = aces === 0 || aces === 4 ? 'clubs' : aces === 1 ? 'diamonds' : aces === 2 ? 'hearts' : 'spades';
    return bid(5, step);
  }

  // Stayman, opener's rebid: I opened 1NT and partner answered 2♣ (partner's 2♣
  // is the standing bid). Show a four-card major (2♥/2♠), else deny one (2♦).
  const iOpened1NT = myBids.some((b) => b.level === 1 && b.strain === 'notrump');
  if (iOpened1NT && sb && sb.by === partnerSeat && sb.level === 2 && sb.strain === 'clubs') {
    if (lengthIn(hand, 'hearts') >= 4) return bid(2, 'hearts');
    if (lengthIn(hand, 'spades') >= 4) return bid(2, 'spades');
    return bid(2, 'diamonds');
  }

  // Stayman, responder's placement: I bid 2♣ over partner's 1NT and partner has
  // rebid 2♦/2♥/2♠ (the standing bid). Raise a major fit, else settle in notrump.
  const iBidStayman = myLastBid?.level === 2 && myLastBid.strain === 'clubs';
  const partnerOpened1NT = partnerBids.some((b) => b.level === 1 && b.strain === 'notrump');
  if (
    iBidStayman && partnerOpened1NT && sb && sb.by === partnerSeat && sb.level === 2 &&
    (sb.strain === 'diamonds' || sb.strain === 'hearts' || sb.strain === 'spades')
  ) {
    const shown = sb.strain;
    const major: StandardSuit | null = shown === 'hearts' || shown === 'spades' ? shown : null;
    if (major && lengthIn(hand, major) >= 4) {
      // Found our 4-4 major fit. Game with 10+ (≈25 combined), invite with 8–9.
      return hcp >= 10 ? bid(4, major) : bid(3, major);
    }
    // No major fit: notrump by strength.
    if (hcp >= 10) return bid(3, 'notrump');
    if (hcp >= 8) return bid(2, 'notrump');
    return { kind: 'pass' };
  }

  // ── Opening: no real bid has been made yet ──────────────────────────────
  if (sb === null) {
    if (isBalanced(hand) && hcp >= 15 && hcp <= 17) return bid(1, 'notrump');
    if (hcp >= 13) return bid(1, longestSuit(hand));
    // Weak two: a good six-card ♦/♥/♠ suit on sub-opening values.
    if (hcp >= 5 && hcp <= 10) {
      const suit = weakTwoSuit(hand);
      if (suit) return bid(2, suit);
    }
    return { kind: 'pass' };
  }

  // Already a standing bid. Outside the conventions above, bid a real call at
  // most once more.
  if (iHaveBid) return { kind: 'pass' };
  const sbSide = teamOf(partnerships, sb.by);

  if (sbSide === mySide) {
    // Partner owns the contract.
    // Stayman: over partner's 1NT, ask for a major with game interest + a major.
    if (sb.by === partnerSeat && sb.level === 1 && sb.strain === 'notrump' && hcp >= 8 && hasFourCardMajor(hand)) {
      return bid(2, 'clubs');
    }
    // Otherwise a single conservative raise of a suit with a fit.
    if (sb.strain !== 'notrump' && hcp >= 6 && lengthIn(hand, sb.strain as StandardSuit) >= 3 && sb.level < 4) {
      return bid(((sb.level + 1) as Level), sb.strain);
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
