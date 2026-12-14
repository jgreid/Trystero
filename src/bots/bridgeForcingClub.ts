// Forcing 1♣ (balanced club): Jeff's system, bid and explained in one place.
//
// The system (see bridgeSystems.ts and the research in the PR): Standard
// American with one change at the one level.
//
//   1♣  forcing. One of: balanced 12–16 with no 5-card major (with 15–16 only
//       when two suits are unstopped, else 1NT); balanced 18–19 (rebids 2NT);
//       an unbalanced 13–21 with clubs the longest suit (5+); or 4-4-1-4.
//   1♦  5+ diamonds, or four diamonds in a 4-4-4-1 (12+ balanced, 13+ otherwise).
//   1♥/1♠  as Standard American (12+ when balanced).
//   1NT 15–17 balanced; 2♣ strong; 2NT 20–21; weak twos — all unchanged.
//
// Over 1♣:  1♦ = negative, 0–7, any shape (artificial).
//           1♥/1♠ = 4+ cards, 8+ (forcing).   1NT = 8–10 balanced, no major.
//           2♣/2♦ = 5+ cards, 8+, no major.   2NT = 11–12, 3NT = 13+, balanced.
//
// After 1♣–1♦ opener: 1♥/1♠ with a 4-card major (12–16), 1NT balanced 12–16,
// 2♣ long clubs 12–16, 2NT balanced 18–19, 3♣ long clubs 17+. Game is out of
// reach opposite 0–7 unless opener has 18+, so the auction stops low.
//
// `forcingClubCall` owns every call of a side that plays this system while the
// auction is still unopened or our side opened 1♣ (it returns null otherwise,
// and Standard American takes over: 1♦/1♥/1♠/1NT openings, competition, the
// conventions). Its mirror for the explanations is bridgeExplainForcingClub.ts
// (kept apart for the bundle: explanations load only with the auction UI);
// tests/bridgeExplain.test.ts checks every explained bound against the hand
// the bidder here made the call with, so the two cannot drift unnoticed.

import type { Call, Card, StandardSuit } from '../core/types.js';
import { type AuctionView, type BidCall, same } from './bridgeAuctionView.js';
type Level = BidCall['level'];

const SUITS: readonly StandardSuit[] = ['clubs', 'diamonds', 'hearts', 'spades'];
const HCP: Record<number, number> = { 14: 4, 13: 3, 12: 2, 11: 1 };
const PASS: Call = { kind: 'pass' };

const hcpOf = (hand: readonly Card[]): number => hand.reduce((s, c) => s + (HCP[c.rank] ?? 0), 0);
const len = (hand: readonly Card[], s: StandardSuit): number => hand.filter((c) => c.suit === s).length;
/** The bidder's "balanced": no singleton or void and no suit longer than five. */
const balanced = (hand: readonly Card[]): boolean => SUITS.every((s) => len(hand, s) >= 2 && len(hand, s) <= 5);
const is4441 = (hand: readonly Card[]): boolean => {
  const l = SUITS.map((s) => len(hand, s)).sort();
  return l[0] === 1 && l[1] === 4 && l[2] === 4 && l[3] === 4;
};
/** A notrump stopper: A, Kx, Qxx or Jxxx. */
function stopped(hand: readonly Card[], s: StandardSuit): boolean {
  const cards = hand.filter((c) => c.suit === s);
  const has = (r: number) => cards.some((c) => c.rank === r);
  return has(14) || (has(13) && cards.length >= 2) || (has(12) && cards.length >= 3) || (has(11) && cards.length >= 4);
}
const unstoppedSuits = (hand: readonly Card[]): number => SUITS.filter((s) => !stopped(hand, s)).length;
/** Longest suit, ties to the higher suit (the Standard bidder's rule). */
function longest(hand: readonly Card[]): StandardSuit {
  let best: StandardSuit = 'clubs';
  let n = -1;
  for (const s of SUITS) if (len(hand, s) >= n) [best, n] = [s, len(hand, s)];
  return best;
}
/** A 4+ card major, hearts first ("up the line"), or null. */
const fourCardMajor = (hand: readonly Card[]): 'hearts' | 'spades' | null =>
  len(hand, 'hearts') >= 4 && len(hand, 'hearts') >= len(hand, 'spades') ? 'hearts' : len(hand, 'spades') >= 4 ? 'spades' : null;

const bidOf = (level: number, strain: BidCall['strain']): BidCall => ({ kind: 'bid', level: level as Level, strain });

/** Does this side's 1♣ own the auction? (Unopened, or our first bid was the forcing 1♣.) */
export function forcingClubOwns(v: AuctionView): boolean {
  if (v.sb === null) return true;
  if (!v.weOpened || !same(v.opening, 1, 'clubs')) return false;
  // An overcall directly over the 1♣ releases the force and ends the 1♦
  // negative: the auction goes on in Standard American's free bids
  // (bridgeBidder.ts respondOverOvercall), where a raise of clubs wants five.
  const at = v.prior.findIndex((c) => c.call.kind === 'bid');
  return v.prior[at + 1]?.call.kind !== 'bid';
}

export interface ForcingClubOptions {
  /** Minimum HCP to open an unbalanced hand (the persona's dial; 13 standard). */
  readonly openHcpMin: number;
  /** A sub-minimum hand the Standard bidder opens anyway by the Rule of 20. */
  readonly ruleOf20?: boolean;
}

/**
 * The call this seat makes under the Forcing 1♣, or null where Standard
 * American decides. `legal` filters every bid (an overtaken call becomes a pass).
 */
export function forcingClubCall(
  v: AuctionView,
  hand: readonly Card[],
  legal: (c: Call) => boolean,
  opts: ForcingClubOptions,
): Call | null {
  if (!forcingClubOwns(v)) return null;
  const hcp = hcpOf(hand);
  const safe = (c: Call): Call => (legal(c) ? c : PASS);
  const bid = (level: number, strain: BidCall['strain']): Call => safe(bidOf(level, strain));
  const bal = balanced(hand);
  const major = fourCardMajor(hand);

  // ── Opening ──
  if (v.sb === null) {
    if (bal && hcp >= 15 && hcp <= 17) return hcp <= 16 && unstoppedSuits(hand) >= 2 ? bid(1, 'clubs') : bid(1, 'notrump');
    if (bal && hcp >= 20 && hcp <= 21) return bid(2, 'notrump');
    if (hcp >= 22) return bid(2, 'clubs');
    if (bal && hcp >= 18) return bid(1, 'clubs');
    const balMin = opts.openHcpMin - 1;
    if (bal && hcp >= balMin) {
      const five = SUITS.find((s) => s !== 'clubs' && len(hand, s) >= 5);
      return five ? bid(1, five) : bid(1, 'clubs');
    }
    if (!bal && hcp >= opts.openHcpMin) {
      if (is4441(hand)) return len(hand, 'diamonds') === 4 ? bid(1, 'diamonds') : bid(1, 'clubs');
      return bid(1, longest(hand));
    }
    // A 10–11 count with Rule-of-20 shape opens too (1 of the longest suit; with
    // clubs that is the forcing 1♣'s "5+ clubs" branch).
    if (opts.ruleOf20) return is4441(hand) ? bid(1, len(hand, 'diamonds') === 4 ? 'diamonds' : 'clubs') : bid(1, longest(hand));
    return null; // weak twos, preempts and passes: Standard American
  }

  const partnerOpened = v.openerSeat === v.partner;
  const P = v.partnerBids.at(-1) ?? null;
  const rhoBid = v.sb !== null && v.sb.by !== v.partner && v.sb.by !== v.seat;

  // ── Responder's first call ──
  if (partnerOpened && !v.iHaveBid) {
    if (v.iHaveActed) return PASS;
    if (rhoBid) return PASS; // a later bid of theirs over partner's 1♣ (after my pass)
    if (hcp <= 7) return bid(1, 'diamonds');
    if (major) return bid(1, major);
    if (bal) return hcp >= 13 ? bid(3, 'notrump') : hcp >= 11 ? bid(2, 'notrump') : bid(1, 'notrump');
    return len(hand, 'diamonds') >= len(hand, 'clubs') ? bid(2, 'diamonds') : bid(2, 'clubs');
  }

  // ── Opener's rebid ──
  if (v.openerSeat === v.seat && v.myBids.length === 1 && P) {
    const longClubs = !bal && len(hand, 'clubs') >= 5;
    const strong = bal && hcp >= 18;
    if (same(P, 1, 'diamonds')) {
      if (strong) return bid(2, 'notrump');
      if (longClubs && hcp >= 17) return bid(3, 'clubs');
      if (major) return bid(1, major);
      if (longClubs) return bid(2, 'clubs');
      return bid(1, 'notrump');
    }
    if (P.level === 1 && (P.strain === 'hearts' || P.strain === 'spades')) {
      const M = P.strain;
      if (len(hand, M) >= 4) return strong || hcp >= 17 ? bid(4, M) : hcp >= 15 ? bid(3, M) : bid(2, M);
      if (M === 'hearts' && len(hand, 'spades') >= 4 && !strong) return bid(1, 'spades');
      if (strong) return bid(3, 'notrump');
      if (longClubs) return hcp >= 17 ? bid(3, 'clubs') : bid(2, 'clubs');
      return hcp >= 15 ? bid(2, 'notrump') : bid(1, 'notrump');
    }
    if (same(P, 1, 'notrump')) {
      if (strong || hcp >= 17) return bid(3, 'notrump');
      if (longClubs) return bid(2, 'clubs');
      return hcp >= 15 ? bid(2, 'notrump') : PASS;
    }
    if (P.level === 2 && (P.strain === 'clubs' || P.strain === 'diamonds')) {
      if (strong || hcp >= 17) return bid(3, 'notrump');
      return bid(2, 'notrump');
    }
    if (same(P, 2, 'notrump')) return hcp >= 14 ? bid(3, 'notrump') : PASS;
    return PASS;
  }

  // ── Responder's second call ──
  if (partnerOpened && v.myBids.length === 1 && P && v.partnerBids.length === 2) {
    const mine = v.myBids[0]!;
    if (same(mine, 1, 'diamonds')) {
      if (same(P, 2, 'notrump') || same(P, 3, 'clubs')) return hcp >= 6 ? bid(3, 'notrump') : PASS;
      if (P.level === 1 && (P.strain === 'hearts' || P.strain === 'spades')) {
        if (len(hand, P.strain) >= 4 && hcp >= 4) return bid(2, P.strain);
        if (P.strain === 'hearts' && len(hand, 'spades') >= 5) return bid(1, 'spades');
        return PASS;
      }
      if (same(P, 1, 'notrump')) {
        const five = (['spades', 'hearts', 'diamonds'] as const).find((s) => len(hand, s) >= 5);
        return five ? bid(2, five) : PASS;
      }
      return PASS;
    }
    if (mine.level === 1 && (mine.strain === 'hearts' || mine.strain === 'spades')) {
      const M = mine.strain;
      if (same(P, 2, M)) return hcp >= 11 ? bid(4, M) : hcp >= 9 ? bid(3, M) : PASS;
      if (same(P, 3, M)) return hcp >= 9 ? bid(4, M) : PASS;
      if (same(P, 1, 'spades')) {
        if (len(hand, 'spades') >= 4) return hcp >= 13 ? bid(4, 'spades') : hcp >= 11 ? bid(3, 'spades') : bid(2, 'spades');
        return hcp >= 13 ? bid(3, 'notrump') : hcp >= 11 ? bid(2, 'notrump') : bid(1, 'notrump');
      }
      if (same(P, 1, 'notrump') || same(P, 2, 'clubs')) {
        if (hcp >= 13) return bid(3, 'notrump');
        if (hcp >= 11) return bid(2, 'notrump');
        if (same(P, 1, 'notrump') && len(hand, M) >= 5) return bid(2, M);
        return PASS;
      }
      if (same(P, 2, 'notrump')) return hcp >= 9 ? bid(3, 'notrump') : PASS;
      if (same(P, 3, 'clubs')) return bid(3, 'notrump');
      return PASS;
    }
    if (same(P, 2, 'notrump')) return hcp >= 11 ? bid(3, 'notrump') : PASS;
    return PASS;
  }

  // ── Opener's third call: accept an invitation with the top of the range ──
  if (v.openerSeat === v.seat && v.myBids.length === 2 && P && v.partnerBids.length === 2) {
    const myLast = v.myBids[1]!;
    if (same(P, 2, 'notrump')) return hcp >= 14 ? bid(3, 'notrump') : PASS;
    if (P.level === 3 && P.strain === myLast.strain && (P.strain === 'hearts' || P.strain === 'spades'))
      return hcp >= 14 ? bid(4, P.strain) : PASS;
    if (P.level === 2 && (P.strain === 'spades') && same(myLast, 1, 'spades')) return PASS;
    if (P.level === 3 && P.strain === 'spades' && same(myLast, 1, 'spades')) return hcp >= 14 ? bid(4, 'spades') : PASS;
    return PASS;
  }
  return PASS;
}
