// A SANE, competent Bridge bidder (STAGE6_BRIDGE_PLAN.md D6).
//
// The use case is four humans playing online with bots filling empty seats, so
// the bar is a partner who bids like a solid club player: opens sound hands,
// finds the fit, bids the GAMES and SLAMS the partnership has the values for,
// and knows the standard gadgets a human partner will try to use.
//
// Light Standard American, point-count driven:
//
//   Opening (no bid yet)
//     • 15–17 balanced → 1NT           • 20–21 balanced → 2NT
//     • 22+            → 2♣ (strong, artificial, game-forcing)
//     • 13+            → 1 of the longest suit
//     • 5–10, good six-card ♦/♥/♠ → weak two;  7-card suit → 3-level preempt
//
//   Responding (partner opened) — responder is CAPTAIN and places the contract
//   by strength, jumping straight to game rather than making one timid raise:
//     • fit + 6–9 → single raise · +10–12 → limit raise · +13 → game · big → slam
//     • over 1NT: Jacoby transfers on a 5-card major, Stayman on a 4-card major,
//       3NT to play, 2NT to invite, 4NT quantitative slam try
//
//   Opener's rebid shows the strength the opening hid; invitations are accepted
//   or declined by the invitee's own maximum, so 25+ combined lands in game.
//
// Standard conventions, each gated on its exact sequence and always degrading to
// a legal call (the auction can never be illegal or run away — the engine also
// caps it via the consecutive-pass counter):
//
//   • Weak-two & preemptive openings.
//   • Stayman and Jacoby transfers over 1NT (both seats).
//   • Strong 2♣ with a game-forcing 2♦ waiting response.
//   • Blackwood 4NT (ask + answer + placement) and the 5NT king-ask for grands;
//     4NT over a natural notrump auction is read as quantitative, not Blackwood.
//   • Takeout doubles of an opponent's opening, with a mandatory advance.
//
// Everything is deterministic from the visible auction + this seat's hand. The
// conventions are always on; a side whose agreements (`ctx.agreements`) name the
// Forcing 1♣ bids its openings and 1♣ auctions through bridgeForcingClub.ts and
// everything else here. What each call means, in words, is bridgeExplain.ts.

import type { Call, Card, Partnerships, SeatIndex, StandardSuit, Strain } from '../core/types.js';
import { CROSS_TABLE, STANDARD_SUITS, teamOf } from '../core/types.js';
import type { BotContext } from './types.js';
import { isLegalCall, legalCalls, strainRank } from '../modules/auction.js';
import { type BridgePersona, STANDARD_PERSONA } from './bridgePersona.js';
import { systemOf } from './bridgeSystems.js';
import { auctionView } from './bridgeAuctionView.js';
import { forcingClubCall } from './bridgeForcingClub.js';

type BidCall = Extract<Call, { kind: 'bid' }>;
type Level = BidCall['level'];

const HCP: Record<number, number> = { 14: 4, 13: 3, 12: 2, 11: 1 };
const MAJORS: readonly StandardSuit[] = ['hearts', 'spades'];
/** Suits eligible for a weak-two opening (2♣ is reserved for the strong opening). */
const WEAK_TWO_SUITS: readonly StandardSuit[] = ['diamonds', 'hearts', 'spades'];

export function highCardPoints(hand: readonly Card[]): number {
  return hand.reduce((s, c) => s + (HCP[c.rank] ?? 0), 0);
}

const lengthIn = (hand: readonly Card[], suit: StandardSuit): number =>
  hand.filter((c) => c.suit === suit).length;

const aceCount = (hand: readonly Card[]): number => hand.filter((c) => c.rank === 14).length;
const kingCount = (hand: readonly Card[]): number => hand.filter((c) => c.rank === 13).length;

const isMajor = (s: Strain): boolean => s === 'hearts' || s === 'spades';

const hasFourCardMajor = (hand: readonly Card[]): boolean =>
  MAJORS.some((s) => lengthIn(hand, s) >= 4);

/**
 * Length points on top of HCP for suit contracts: a rough short-suit count once
 * a fit is known (void 3 / singleton 2 / doubleton 1). Kept modest so the bidder
 * doesn't wildly overvalue; used only to nudge borderline raise decisions.
 */
function shortnessPoints(hand: readonly Card[]): number {
  let pts = 0;
  for (const s of STANDARD_SUITS) {
    const n = lengthIn(hand, s);
    if (n === 0) pts += 3;
    else if (n === 1) pts += 2;
    else if (n === 2) pts += 1;
  }
  return pts;
}

/**
 * Losing-Trick Count: per suit, the top three cards that are not the A, K or Q
 * (a singleton other than the ace is one loser; a doubleton loses one without
 * both A and K). The standard way to value a hand ONCE A FIT IS FOUND: with
 * shape, HCP undersell it, and HCP-only raises stranded games that make on
 * 22–24 points with a singleton (bench/bridge-dd-eval.ts). A minimum opener has
 * about 7 losers; a single raise 9, a limit raise 8; tricks ≈ 24 − both counts.
 */
export function losingTrickCount(hand: readonly Card[]): number {
  let losers = 0;
  for (const s of STANDARD_SUITS) {
    const ranks = hand.filter((c) => c.suit === s).map((c) => c.rank).sort((a, b) => b - a);
    const top = ranks.slice(0, Math.min(3, ranks.length));
    const honours = top.length === 1 ? [14] : top.length === 2 ? [14, 13] : [14, 13, 12];
    losers += top.filter((r) => !honours.includes(r)).length;
  }
  return losers;
}

/** Balanced ≈ no void/singleton and no suit longer than five. */
function isBalanced(hand: readonly Card[]): boolean {
  return STANDARD_SUITS.every((s) => {
    const n = lengthIn(hand, s);
    return n >= 2 && n <= 5;
  });
}

/** No singleton or void — suitable for a notrump rebid even if not strictly 4333/4432. */
function noShortSuit(hand: readonly Card[]): boolean {
  return STANDARD_SUITS.every((s) => lengthIn(hand, s) >= 2);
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

/**
 * The one-level opening suit, five-card majors (as Standard American and the
 * convention card say): the longest suit, but a major only with five or more;
 * without one, the longer minor (1♦ with 4-4, 1♣ with 3-3). Before this the
 * bidder opened a four-card major whenever it was the longest suit, while its
 * partner raised on three-card support as if it promised five.
 */
function openingSuit(hand: readonly Card[]): StandardSuit {
  const s = longestSuit(hand);
  if ((s === 'hearts' || s === 'spades') && lengthIn(hand, s) < 5) {
    return lengthIn(hand, 'diamonds') > lengthIn(hand, 'clubs') || (lengthIn(hand, 'diamonds') === 4 && lengthIn(hand, 'clubs') === 4)
      ? 'diamonds'
      : 'clubs';
  }
  return s;
}

/** The longest 6+ card major (for a natural jump to game / rebid), or null. */
function longMajorSix(hand: readonly Card[]): StandardSuit | null {
  for (const s of MAJORS) if (lengthIn(hand, s) >= 6) return s;
  return null;
}

/** The longest 7+ card suit (for a 3-level preempt), or null. Any suit. */
function sevenCardSuit(hand: readonly Card[]): StandardSuit | null {
  let best: StandardSuit | null = null;
  let bestLen = 6; // require ≥ 7
  for (const s of STANDARD_SUITS) {
    const n = lengthIn(hand, s);
    if (n >= 7 && n > bestLen) {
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

/**
 * Aces shown by a Blackwood step. The 5♣ = 0-or-4 response is always read as 0:
 * the asker's own ace count (`_myAces`) is accepted but deliberately unused —
 * see the clubs branch for why 0 is the safe read either way.
 */
function acesFromStep(step: Strain, _myAces: number): number {
  if (step === 'diamonds') return 1;
  if (step === 'hearts') return 2;
  if (step === 'spades') return 3;
  // clubs = 0 or 4. If I hold an ace, partner cannot hold 4, so it's 0. If I
  // hold none, the ambiguity is real — and 0 is overwhelmingly more likely
  // than 4 (an aceless asker rarely faces a 4-ace partner). Reading it as 4
  // drove the asker to slam missing all four aces. Both cases resolve to 0, so
  // the count is never consulted: assume 0 and sign off.
  return 0;
}

/**
 * Kings shown by a 5NT-response step (same shape as the ace steps); the 0-or-4
 * clubs step is always read as 0 and `_myKings` is likewise unused.
 */
function kingsFromStep(step: Strain, _myKings: number): number {
  if (step === 'diamonds') return 1;
  if (step === 'hearts') return 2;
  if (step === 'spades') return 3;
  // clubs = 0 or 4: same conservative read as acesFromStep.
  return 0;
}

const PARTNERSHIPS: Partnerships = CROSS_TABLE;

const isBid = (c: Call): c is BidCall => c.kind === 'bid';

/**
 * Build a bidder for a given playing-style persona. The returned function reads
 * the auction off ctx.state.phase and returns a legal call (pass on anything
 * uncertain). The persona's dials shade the opening / game / slam / competitive
 * thresholds; `STANDARD_PERSONA` (all neutral) is the tuned baseline.
 */
export function makeBridgeBidder(persona: BridgePersona = STANDARD_PERSONA): (ctx: BotContext) => Call {
  return function bridgeBidder(ctx: BotContext): Call {
  const { state, seat, def } = ctx;
  if (state.phase.kind !== 'auction') return { kind: 'pass' };
  const phase = state.phase;
  const partnerships = def.partnerships ?? PARTNERSHIPS;
  const mySide = teamOf(partnerships, seat);
  const hand = state.hands[seat];
  const hcp = highCardPoints(hand);
  const PASS: Call = { kind: 'pass' };

  // Persona shading: shave `shade` points off a threshold (positive = act on
  // lighter values). Game/slam/compete families each move on one dial.
  const openHcpMin = persona.openingHcpMin;
  const game = (base: number): number => base - persona.gameShade;
  const slam = (base: number): number => base - persona.slamShade;
  const compete = (base: number): number => base - persona.competeShade;

  const legal = (call: Call): boolean => isLegalCall(phase, call, mySide, partnerships);
  const safe = (call: Call): Call => (legal(call) ? call : PASS);
  const bid = (level: number, strain: Strain): Call => safe({ kind: 'bid', level: level as Level, strain });
  /**
   * Cheapest legal bid in `strain` at or above `minLevel`, or null if none.
   * Used to place a Blackwood/king-ask sign-off in the AGREED TRUMP even when
   * the artificial ace/king response has pushed the auction past the intended
   * level — so it never degrades to PASS, which would abandon the contract in
   * the meaningless response strain (a misfit).
   */
  const cheapestLegalInStrain = (strain: Strain, minLevel: number): Call | null => {
    for (let lvl = Math.max(1, minLevel); lvl <= 7; lvl++) {
      const call: Call = { kind: 'bid', level: lvl as Level, strain };
      if (legal(call)) return call;
    }
    return null;
  };

  const pair = partnerships[mySide];
  const partnerSeat: SeatIndex = pair[0] === seat ? pair[1] : pair[0];
  const seatBids = (s: SeatIndex): BidCall[] =>
    phase.calls.filter((c) => c.seat === s && isBid(c.call)).map((c) => c.call as BidCall);
  const myBids = seatBids(seat);
  const partnerBids = seatBids(partnerSeat);
  const myLastBid = myBids.at(-1) ?? null;
  const iHaveBid = myBids.length > 0;
  const iHaveActed = phase.calls.some((c) => c.seat === seat && c.call.kind !== 'pass');
  const sb = phase.standingBid;

  // A side playing the Forcing 1♣ bids its openings and its 1♣ auctions there.
  if (systemOf(ctx.agreements, mySide) === 'forcingClub') {
    const fc = forcingClubCall(auctionView(phase.calls, seat, partnerships), hand, legal, { openHcpMin, ruleOf20: opensAtOneLevel() });
    if (fc) return fc;
  }

  // Our side's opening = the first bid our partnership made this auction.
  const ourSeatedBids = phase.calls.filter((c) => teamOf(partnerships, c.seat) === mySide && isBid(c.call));
  const opening: BidCall | null = (ourSeatedBids[0]?.call as BidCall | undefined) ?? null;
  const openerSeat: SeatIndex | null = ourSeatedBids[0]?.seat ?? null;
  const iAmOpener = openerSeat === seat;
  const partnerOpened = openerSeat === partnerSeat;
  const partnerOpened1NT = partnerBids.some((b) => b.level === 1 && b.strain === 'notrump');
  const iOpened1NT = myBids.some((b) => b.level === 1 && b.strain === 'notrump');
  const iOpenedNT = myBids.some((b) => (b.level === 1 || b.level === 2) && b.strain === 'notrump');

  // ── Slam machinery (Blackwood / quantitative / 5NT king-ask) ─────────────
  // Checked first: 4NT/5NT own their sequences regardless of the tree below.

  // A completed Jacoby transfer agrees the transferred major, so partner's later
  // 4NT is Blackwood — NOT a quantitative notrump raise. (agreedTrump() alone
  // misses this: the transferrer never *names* the major, opener does.)
  const completedTransferMajor: StandardSuit | null =
    iOpened1NT && partnerBids.some((b) => b.level === 2 && b.strain === 'diamonds') && myBids.some((b) => b.level === 2 && b.strain === 'hearts')
      ? 'hearts'
      : iOpened1NT && partnerBids.some((b) => b.level === 2 && b.strain === 'hearts') && myBids.some((b) => b.level === 2 && b.strain === 'spades')
        ? 'spades'
        : null;

  // Answer partner's 4NT — Blackwood ace-ask, unless it is a quantitative raise
  // of my own notrump opening (no trump agreed), which I accept/decline instead.
  if (sb && sb.by === partnerSeat && sb.level === 4 && sb.strain === 'notrump') {
    if (iOpenedNT && !agreedTrump() && !completedTransferMajor) {
      const twoNT = myBids.some((b) => b.level === 2 && b.strain === 'notrump');
      // A 2NT opener (20–21) accepts the quantitative raise only at its maximum
      // (21) — accepting on the 20-count minimum made the invitation a no-op
      // (a forced, poor 6NT). A 1NT opener (15–17) still accepts on 16–17.
      const acceptFrom = twoNT ? 21 : 16;
      return hcp >= acceptFrom ? bid(6, 'notrump') : PASS;
    }
    const aces = aceCount(hand);
    const step: Strain = aces === 0 || aces === 4 ? 'clubs' : aces === 1 ? 'diamonds' : aces === 2 ? 'hearts' : 'spades';
    return bid(5, step);
  }
  // Answer partner's 5NT king-ask (only ever bid after Blackwood).
  if (sb && sb.by === partnerSeat && sb.level === 5 && sb.strain === 'notrump') {
    const kings = kingCount(hand);
    const step: Strain = kings === 0 || kings === 4 ? 'clubs' : kings === 1 ? 'diamonds' : kings === 2 ? 'hearts' : 'spades';
    return bid(6, step);
  }
  // Place the contract after partner answered MY 4NT Blackwood.
  if (myLastBid && myLastBid.level === 4 && myLastBid.strain === 'notrump' &&
      sb && sb.by === partnerSeat && sb.level === 5 && sb.strain !== 'notrump') {
    const t = slamTrump();
    if (t) {
      const total = aceCount(hand) + acesFromStep(sb.strain, aceCount(hand));
      // Sign off / place the slam in the AGREED TRUMP. The artificial ace
      // response can sit above 5-of-trump (e.g. trump ♣, response 5♥), so use
      // the cheapest legal level in trump rather than a bare bid(5,t) that would
      // PASS and strand the contract in the response strain.
      if (total <= 2) return cheapestLegalInStrain(t, 5) ?? PASS; // two missing → sign off
      if (total === 3) return cheapestLegalInStrain(t, 6) ?? PASS; // one missing → small slam
      return bid(5, 'notrump');                                    // all four → ask for kings
    }
  }
  // Place the grand after partner answered MY 5NT king-ask.
  if (myLastBid && myLastBid.level === 5 && myLastBid.strain === 'notrump' &&
      sb && sb.by === partnerSeat && sb.level === 6 && sb.strain !== 'notrump') {
    const t = slamTrump();
    if (t) {
      const totalK = kingCount(hand) + kingsFromStep(sb.strain, kingCount(hand));
      if (totalK >= 3) return bid(7, t); // enough kings → grand (7-of-trump always legal here)
      // Small slam in trump. If the artificial king response sits at/above
      // 6-of-trump (e.g. trump ♣, response 6♥), place 6NT rather than PASS into
      // the response strain or overbid to a grand off a king.
      return legal({ kind: 'bid', level: 6, strain: t }) ? bid(6, t) : bid(6, 'notrump');
    }
  }

  // ── Notrump convention continuations (Stayman / Jacoby transfers) ─────────

  // Stayman, opener's rebid: I opened 1NT and partner answered 2♣.
  if (iOpened1NT && sb && sb.by === partnerSeat && sb.level === 2 && sb.strain === 'clubs') {
    if (lengthIn(hand, 'hearts') >= 4) return bid(2, 'hearts');
    if (lengthIn(hand, 'spades') >= 4) return bid(2, 'spades');
    return bid(2, 'diamonds');
  }
  // Jacoby transfer, opener completes: partner's 2♦ shows hearts, 2♥ shows spades.
  if (iOpened1NT && sb && sb.by === partnerSeat && sb.level === 2 &&
      (sb.strain === 'diamonds' || sb.strain === 'hearts')) {
    return bid(2, sb.strain === 'diamonds' ? 'hearts' : 'spades');
  }
  // Stayman, responder's placement: I bid 2♣ and partner rebid 2♦/2♥/2♠.
  const iBidStayman = myLastBid?.level === 2 && myLastBid.strain === 'clubs';
  if (
    iBidStayman && partnerOpened1NT && sb && sb.by === partnerSeat && sb.level === 2 &&
    (sb.strain === 'diamonds' || sb.strain === 'hearts' || sb.strain === 'spades')
  ) {
    const shown = sb.strain;
    const major: StandardSuit | null = shown === 'hearts' || shown === 'spades' ? shown : null;
    if (major && lengthIn(hand, major) >= 4) {
      return hcp >= 10 ? bid(4, major) : bid(3, major); // 4-4 fit: game with 10+, invite with 8–9
    }
    if (hcp >= slam(18)) return bid(6, 'notrump');  // no fit, 33+ combined: small slam
    if (hcp >= slam(16)) return bid(4, 'notrump');  // no fit: quantitative slam try
    if (hcp >= 10) return bid(3, 'notrump');
    if (hcp >= 8) return bid(2, 'notrump');
    return PASS;
  }
  // Jacoby transfer, responder's placement: I transferred and partner completed.
  const myTransfer =
    myLastBid && myLastBid.level === 2 && (myLastBid.strain === 'diamonds' || myLastBid.strain === 'hearts');
  if (myTransfer && partnerOpened1NT && sb && sb.by === partnerSeat && sb.level === 2) {
    const M: StandardSuit = myLastBid!.strain === 'diamonds' ? 'hearts' : 'spades';
    if (sb.strain === M) {
      const len = lengthIn(hand, M);
      if (hcp >= 16) return bid(4, 'notrump');                       // slam try
      if (hcp >= 10) return len >= 6 ? bid(4, M) : bid(3, 'notrump'); // game (4M with 6+, else 3NT)
      if (hcp >= 8) return len >= 6 ? bid(3, M) : bid(2, 'notrump');  // invite
      return PASS;                                                    // weak: play 2M
    }
  }

  // 1NT opener answers responder's invitations — accept with a maximum (16–17).
  // Before this, a 1NT opener accepted every 2NT invitation (the generic "14+"
  // rebid rule, which every 15–17 hand meets) and declined every 3♥/3♠ one.
  if (opened1NTMyself() && sb && sb.by === partnerSeat) {
    const M = completedTransferMajor;
    if (sb.level === 2 && sb.strain === 'notrump') {
      if (M && lengthIn(hand, M) >= 3) return hcp >= 16 ? bid(4, M) : bid(3, M);
      return hcp >= 16 ? bid(3, 'notrump') : PASS;
    }
    if (sb.level === 3 && isMajor(sb.strain) && myBids.some((b) => b.strain === sb.strain)) {
      return hcp >= 16 || (hcp === 15 && losingTrickCount(hand) <= 6) ? bid(4, sb.strain) : PASS;
    }
    if (sb.level === 3 && sb.strain === 'notrump' && M && lengthIn(hand, M) >= 3) return bid(4, M);
  }

  // ── Opening: no bid has been made yet ────────────────────────────────────
  if (sb === null) {
    if (isBalanced(hand) && hcp >= 15 && hcp <= 17) return bid(1, 'notrump');
    if (isBalanced(hand) && hcp >= 20 && hcp <= 21) return bid(2, 'notrump');
    if (hcp >= 22) return bid(2, 'clubs'); // strong, artificial, game-forcing
    if (opensAtOneLevel()) return bid(1, openingSuit(hand));
    if (hcp >= 5 && hcp <= 10) {
      const seven = sevenCardSuit(hand);
      if (seven) return bid(3, seven);       // preemptive 3-level opening
      const wk = weakTwoSuit(hand);
      if (wk) return bid(2, wk);              // weak two
    }
    return PASS;
  }

  // Did OUR side open the auction (the very first bid was ours)?
  const firstBid = phase.calls.find((c) => isBid(c.call));
  const weOpened = firstBid ? teamOf(partnerships, firstBid.seat) === mySide : false;

  // ── Constructive auction: our side opened ────────────────────────────────
  // Responder captains; opener rebids to show the strength the opening hid. Runs
  // even if an opponent later overcalls — every branch goes through the legal-or-
  // pass wrappers, so interference that jumps past our intended call just turns
  // it into a pass rather than an illegal bid, and a side with the values never
  // goes silent the moment RHO speaks.
  if (opening && weOpened) {
    if (opening.level === 2 && opening.strain === 'clubs') return strongTwoClubs();
    if (partnerOpened && !iHaveBid) return respondToOpening();
    if (iAmOpener && partnerBids.length > 0) return openerRebid();
    if (partnerOpened && iHaveBid) return responderRebid();
    if (iAmOpener && myBids.length === 1 && partnerBids.length === 0) return openerInCompetition();
    return PASS;
  }

  // ── Competitive: opponents opened ────────────────────────────────────────

  // Answer partner's takeout double — mandatory, so it is never left in as a
  // penalty double: bid the longest unbid suit (jump with values).
  const partnerLastCall = [...phase.calls].reverse().find((c) => c.seat === partnerSeat)?.call ?? null;
  if (partnerLastCall?.kind === 'double' && !iHaveActed && teamOf(partnerships, sb.by) !== mySide) {
    return advanceTakeout();
  }

  // A second turn in competition, each at most once (myBids/calls counted), so
  // the auction stays bounded:
  //  • I overcalled and partner raised: bid game with a good hand (16+ or 6 losers).
  //  • I doubled for takeout and partner jumped (11+) in a major I hold four of: game.
  if (iHaveActed && sb.by === partnerSeat) {
    const myCalls = phase.calls.filter((c) => c.seat === seat && c.call.kind !== 'pass');
    if (myCalls.length === 1 && myLastBid && sb.strain === myLastBid.strain && sb.level > myLastBid.level &&
        isMajor(sb.strain) && sb.level < 4 && (hcp >= compete(16) || losingTrickCount(hand) <= 6)) {
      return bid(4, sb.strain);
    }
    const doubled = myCalls.length === 1 && myCalls[0]!.call.kind === 'double';
    if (doubled && isMajor(sb.strain) && sb.level < 4 && lengthIn(hand, sb.strain as StandardSuit) >= 4) {
      const oppLevel = phase.calls.find((c) => isBid(c.call) && teamOf(partnerships, c.seat) !== mySide)!.call as BidCall;
      const minimum = strainRank(sb.strain) > strainRank(oppLevel.strain) ? oppLevel.level : oppLevel.level + 1;
      const jumped = sb.level > minimum; // the advance's level tells a jump (11+) from a minimum
      if (jumped || hcp >= compete(19)) return bid(4, sb.strain);
    }
  }
  if (iHaveActed) return PASS; // one action per seat keeps the auction bounded
  const sbSide = teamOf(partnerships, sb.by);
  if (sbSide === mySide) {
    // Partner overcalled / owns our side's contract. Raise a suit with a fit,
    // jumping to game with real values; otherwise pass.
    if (sb.strain !== 'notrump' && lengthIn(hand, sb.strain as StandardSuit) >= 3) {
      const total = hcp + shortnessPoints(hand);
      if (total >= 13 && isMajor(sb.strain) && sb.level < 4) return bid(4, sb.strain);
      if (hcp >= 6 && sb.level < 4) return bid(sb.level + 1, sb.strain);
    }
    if (sb.by === partnerSeat && sb.level === 1 && sb.strain === 'notrump' && hcp >= 8 && hasFourCardMajor(hand)) {
      return bid(2, 'clubs');
    }
    return PASS;
  }
  // Opponents own the contract. Consider a takeout double of a one-level suit
  // opening (classic shape), else overcall our longest suit.
  if (sb.level === 1 && sb.strain !== 'notrump' && hcp >= compete(13) &&
      lengthIn(hand, sb.strain as StandardSuit) <= 2 &&
      STANDARD_SUITS.filter((s) => s !== sb.strain).every((s) => lengthIn(hand, s) >= 3) &&
      legal({ kind: 'double' })) {
    return { kind: 'double' };
  }
  const suit = longestSuit(hand);
  const suitLen = lengthIn(hand, suit);
  const cheapest = legalCalls(phase, mySide, partnerships)
    .filter((c): c is BidCall => c.kind === 'bid' && c.strain === suit)
    .sort((a, b) => a.level - b.level)[0];
  if (cheapest) {
    if (hcp >= compete(12) && cheapest.level <= 2) return cheapest;
    if (hcp >= compete(13) && cheapest.level === 3 && suitLen >= 6) return cheapest;
  }
  return PASS;

  // ─── Helpers (closures over the auction + this hand) ──────────────────────

  /** Our side's opening was my 1NT (not a 1NT rebid). */
  function opened1NTMyself(): boolean {
    return openerSeat === seat && opening !== null && opening.level === 1 && opening.strain === 'notrump';
  }

  /**
   * Opening values: 12+ HCP, or 10–11 with a shapely hand (the Rule of 20:
   * HCP + the two longest suits ≥ 20). The persona dial (13 = standard) moves
   * both bounds together. The old bar was a flat 13 HCP, which passed hands
   * every club player opens and was the largest single source of missed games
   * against double dummy (bench/bridge-dd-eval.ts).
   */
  function opensAtOneLevel(): boolean {
    if (hcp >= openHcpMin - 1) return true;
    const lens = STANDARD_SUITS.map((s) => lengthIn(hand, s)).sort((a, b) => b - a);
    return hcp >= openHcpMin - 3 && hcp + lens[0]! + lens[1]! >= 20 + (openHcpMin - 13);
  }

  /** The highest suit both partners have bid (a genuinely agreed trump). */
  function agreedTrump(): StandardSuit | null {
    let found: StandardSuit | null = null;
    for (const s of STANDARD_SUITS) {
      if (myBids.some((b) => b.strain === s) && partnerBids.some((b) => b.strain === s)) found = s;
    }
    return found;
  }

  /**
   * Best guess at the trump suit for a slam auction (for Blackwood placement).
   * Only NATURAL suit bids (level ≤ 4) count — the 5♣/5♦/… ace responses and
   * 6♣/… king responses are artificial and must not be mistaken for a fit.
   */
  function slamTrump(): StandardSuit | null {
    const natural = (b: BidCall): b is BidCall & { strain: StandardSuit } =>
      b.level <= 4 && b.strain !== 'notrump';
    let agreed: StandardSuit | null = null;
    for (const s of STANDARD_SUITS) {
      if (myBids.some((b) => natural(b) && b.strain === s) &&
          partnerBids.some((b) => natural(b) && b.strain === s)) agreed = s;
    }
    if (agreed) return agreed;
    for (let i = partnerBids.length - 1; i >= 0; i--) {
      const b = partnerBids[i]!;
      if (natural(b) && lengthIn(hand, b.strain) >= 3) return b.strain;
    }
    for (let i = myBids.length - 1; i >= 0; i--) {
      const b = myBids[i]!;
      if (natural(b) && lengthIn(hand, b.strain) >= 6) return b.strain;
    }
    return null;
  }

  /** A 4+ card suit higher-ranking than `over` that can be shown at the 1-level. */
  function newSuitAtOneLevel(over: Strain): StandardSuit | null {
    let best: StandardSuit | null = null;
    let bestLen = 3;
    for (const s of STANDARD_SUITS) {
      if (strainRank(s) <= strainRank(over)) continue;
      const n = lengthIn(hand, s);
      if (n >= 4 && n > bestLen) {
        bestLen = n;
        best = s;
      }
    }
    return best;
  }

  /** A 5+ card suit lower-ranking than `over` (a natural two-level response). */
  function newSuitAtTwoLevel(over: Strain): StandardSuit | null {
    let best: StandardSuit | null = null;
    let bestLen = 4;
    for (const s of STANDARD_SUITS) {
      if (strainRank(s) >= strainRank(over)) continue;
      const n = lengthIn(hand, s);
      if (n >= 5 && n > bestLen) {
        bestLen = n;
        best = s;
      }
    }
    return best;
  }

  /** Advance partner's takeout double: bid the longest unbid suit (never pass). */
  function advanceTakeout(): Call {
    const oppSuit = sb!.strain as StandardSuit;
    const unbid = STANDARD_SUITS.filter((s) => s !== oppSuit);
    let best = unbid[0]!;
    let bestLen = -1;
    for (const s of unbid) {
      const n = lengthIn(hand, s);
      if (n > bestLen) {
        bestLen = n;
        best = s;
      }
    }
    const cheapest = legalCalls(phase, mySide, partnerships)
      .filter((c): c is BidCall => c.kind === 'bid' && c.strain === best)
      .sort((a, b) => a.level - b.level)[0];
    if (!cheapest) {
      const nt = legalCalls(phase, mySide, partnerships).find(
        (c): c is BidCall => c.kind === 'bid' && c.strain === 'notrump',
      );
      return nt ?? PASS;
    }
    // Game values opposite a takeout double (13+): bid game in a four-card
    // major, or 3NT with the opponents' suit stopped.
    if (hcp >= 13) {
      const major = MAJORS.filter((s) => s !== oppSuit && lengthIn(hand, s) >= 4).sort((a, b) => lengthIn(hand, b) - lengthIn(hand, a))[0];
      if (major && legal({ kind: 'bid', level: 4, strain: major })) return bid(4, major);
      const stop = hand.some((c) => c.suit === oppSuit && c.rank === 14) || (hand.some((c) => c.suit === oppSuit && c.rank === 13) && lengthIn(hand, oppSuit) >= 2);
      if (stop && legal({ kind: 'bid', level: 3, strain: 'notrump' })) return bid(3, 'notrump');
    }
    // Jump the response with invitational+ values.
    if (hcp >= 11 && cheapest.level < 7) {
      const jump: Call = { kind: 'bid', level: (cheapest.level + 1) as Level, strain: best };
      if (legal(jump)) return jump;
    }
    return cheapest;
  }

  /** Responder's first action opposite partner's uncontested opening. */
  function respondToOpening(): Call {
    const open = opening as BidCall;
    const O = open.strain;

    // Opposite 1NT (15–17).
    if (open.level === 1 && O === 'notrump') {
      const hearts5 = lengthIn(hand, 'hearts') >= 5;
      const spades5 = lengthIn(hand, 'spades') >= 5;
      // Jacoby transfers first (opener declares the major).
      if (spades5 && lengthIn(hand, 'spades') >= lengthIn(hand, 'hearts')) return bid(2, 'hearts'); // → spades
      if (hearts5) return bid(2, 'diamonds'); // → hearts
      if (hcp >= 8 && hasFourCardMajor(hand)) return bid(2, 'clubs'); // Stayman
      if (hcp >= slam(18)) return bid(6, 'notrump'); // 33+ combined: small slam
      if (hcp >= slam(16)) return bid(4, 'notrump'); // quantitative slam try (~31–33)
      if (hcp >= game(10)) return bid(3, 'notrump'); // game
      if (hcp >= 8) return bid(2, 'notrump');  // invite
      return PASS;
    }
    // Opposite 2NT (20–21).
    if (open.level === 2 && O === 'notrump') {
      if (hcp >= slam(13)) return bid(6, 'notrump'); // ~33+ → small slam
      if (hcp >= slam(11)) return bid(4, 'notrump'); // ~31–32 → quantitative
      if (hcp >= game(5)) return bid(3, 'notrump');  // ~25+ → game
      return PASS;
    }
    // Opposite a weak two (preemptive, 5–10).
    if (open.level === 2 && O !== 'clubs') {
      const support = lengthIn(hand, O as StandardSuit);
      if (support >= 3 && hcp >= 15) return bid(4, O);
      // Our own long major and opening values: game there (a weak two shows
      // little in defence, but it rarely holds a void in our suit).
      const ownMajor = longMajorSix(hand);
      if (ownMajor && ownMajor !== O && hcp >= 14) return bid(4, ownMajor);
      if (hcp >= 16 && isBalanced(hand)) return bid(3, 'notrump');
      return PASS;
    }
    // Opposite a 3-level preempt.
    if (open.level === 3 && O !== 'notrump') {
      const support = lengthIn(hand, O as StandardSuit);
      if (isMajor(O) && support >= 2 && hcp >= 15) return bid(4, O);
      if (hcp >= 16 && noShortSuit(hand)) return bid(3, 'notrump');
      return PASS;
    }

    // Opposite a one-level suit opening (13–21).
    const suit = O as StandardSuit;
    const support = lengthIn(hand, suit);
    const total = hcp + shortnessPoints(hand);

    // With a minor opening, look for a major fit first: bid a new 4-card major
    // up the line at the one level rather than burying it under a raise.
    if (!isMajor(O) && hcp >= 6) {
      const major = newSuitAtOneLevel(O);
      if (major && (major === 'hearts' || major === 'spades')) return bid(1, major);
    }

    // An eight-card+ fit: raise by strength (length points count once a fit is
    // known, so a shapely hand drives game). Slam-going hands ask via Blackwood.
    const fit = support >= 4 || (isMajor(O) && support >= 3);
    if (fit) {
      // Losers opposite a ~7-loser opener: 7 → game in a major, 8 → limit raise.
      const ltc = losingTrickCount(hand);
      if (total >= slam(19)) return bid(4, 'notrump'); // Blackwood (trump = O via support)
      if (total >= game(13) || (isMajor(O) && ltc <= 7 && hcp >= 8)) return isMajor(O) ? bid(4, O) : (isBalanced(hand) ? bid(3, 'notrump') : bid(5, O));
      if (total >= 10 || (isMajor(O) && ltc <= 8 && hcp >= 6)) return bid(3, O); // limit raise (invitational)
      // Single raise: 6+ HCP, or a distributional raise on a big (5-card+) fit —
      // partner may have a monster and it costs almost nothing.
      if (hcp >= 6 || support >= 5) return bid(2, O);
      return PASS;
    }

    // No fit: show a new suit (natural, forcing) or place in notrump by strength.
    if (hcp >= 6) {
      const oneLevel = newSuitAtOneLevel(O);
      if (oneLevel) return bid(1, oneLevel);
    }
    if (hcp >= game(13)) return bid(3, 'notrump'); // game values, no fit → notrump game
    if (hcp >= 11) {
      const twoLevel = newSuitAtTwoLevel(O);
      if (twoLevel) return bid(2, twoLevel); // a natural two-over-one
      return bid(2, 'notrump');              // invitational notrump
    }
    if (hcp >= 6) return bid(1, 'notrump');  // 6–10 notrump response
    return PASS;
  }

  /** The strong, game-forcing 2♣ auction (our side opened 2♣). */
  function strongTwoClubs(): Call {
    // Responder's first call: a 2♦ waiting bid (game-forcing regardless).
    if (partnerOpened && !iHaveBid) return bid(2, 'diamonds');

    const P = partnerBids.at(-1) ?? null;
    if (iAmOpener) {
      // First rebid over 2♦ waiting: describe the hand.
      if (P && P.level === 2 && P.strain === 'diamonds' && myBids.length === 1) {
        if (isBalanced(hand)) return hcp >= 25 ? bid(3, 'notrump') : bid(2, 'notrump');
        const s = longestSuit(hand);
        return bid(strainRank(s) > strainRank('diamonds') ? 2 : 3, s); // ≥ 2♦; a minor needs the 3-level
      }
      return PASS; // responder captains from here (any slam ask is handled above)
    }

    // Responder's later calls: reach at least game.
    if (partnerOpened && iHaveBid && P) {
      if (P.strain === 'notrump') {
        if (P.level === 2) return hcp >= 11 ? bid(6, 'notrump') : bid(3, 'notrump'); // 22–24 balanced
        return PASS; // opener already showed 25+ (3NT)
      }
      // Opener named a suit (game-forcing): raise with support, else 3NT.
      const sup = lengthIn(hand, P.strain as StandardSuit);
      if (sup >= 3) return isMajor(P.strain) ? bid(4, P.strain) : bid(5, P.strain);
      return bid(3, 'notrump');
    }
    return PASS;
  }

  /** Opener's rebid after partner has responded (uncontested). */
  function openerRebid(): Call {
    const open = opening as BidCall;
    const O = open.strain;
    const P = partnerBids.at(-1)!;
    const total = hcp + shortnessPoints(hand);

    // Partner raised my suit. Push on with extras the opening hid.
    if (P.strain === O && O !== 'notrump' && P.level > open.level) {
      if (P.level === 2) {
        // Single raise ≈ 9 losers: 5 of mine make game (24 − 14 = 10 tricks), 6 invite.
        const ltc = losingTrickCount(hand);
        if (total >= game(18) || (isMajor(O) && ltc <= 5 + persona.gameShade)) return isMajor(O) ? bid(4, O) : (noShortSuit(hand) ? bid(3, 'notrump') : bid(5, O));
        if (total >= 16 || (isMajor(O) && ltc <= 6)) return bid(3, O); // game invitation
        return PASS;
      }
      if (P.level === 3) {
        if (total >= slam(20)) return bid(4, 'notrump');                    // slam try (Blackwood)
        // Partner's limit raise shows 10–12 support points; game needs ~25
        // combined, so accept with 14+ and decline with a dead-minimum
        // opener. (game(13) was tautological — every opener satisfied it by
        // construction, so the PASS below was dead code and 3-level limit
        // raises played identically to game raises.)
        if (total >= game(14) || (isMajor(O) && losingTrickCount(hand) <= 6)) return isMajor(O) ? bid(4, O) : (noShortSuit(hand) ? bid(3, 'notrump') : bid(5, O));
        return PASS;
      }
      // Partner jumped to game (13+ with a fit): look for slam with a big hand.
      if (P.level === 4 && isMajor(O) && total >= slam(20)) return bid(4, 'notrump');
      return PASS;
    }

    // Partner responded 1NT (6–10). Only move with real extras.
    if (P.level === 1 && P.strain === 'notrump') {
      if (hcp >= game(18)) {
        const six = longMajorSix(hand);
        return six ? bid(4, six) : bid(3, 'notrump');
      }
      if (hcp >= 16) return bid(2, 'notrump');
      return PASS;
    }

    // Partner invited in notrump (2NT). Accept with a maximum.
    if (P.level === 2 && P.strain === 'notrump') {
      if (hcp >= 14) return bid(3, 'notrump');
      return PASS;
    }

    if (P.level >= 3) return PASS; // partner already jumped to game

    // Partner bid a new suit R (natural, forcing). Support, rebid notrump, or
    // rebid a long suit — by strength.
    const R = P.strain;
    if (R !== 'notrump' && R !== O) {
      const rSupport = lengthIn(hand, R as StandardSuit);
      if (rSupport >= 4) {
        if (hcp >= 19) return bid(4, R);
        if (hcp >= 16) return bid(3, R); // jump raise (invitational)
        return bid(P.level + 1, R);      // simple raise
      }
      if (noShortSuit(hand)) {
        if (hcp >= 18) return bid(2, 'notrump');
        const nt1 = bid(1, 'notrump');
        return nt1.kind === 'bid' ? nt1 : bid(2, 'notrump'); // cheapest legal notrump
      }
      const six = longMajorSix(hand) ?? (lengthIn(hand, O as StandardSuit) >= 6 ? (O as StandardSuit) : null);
      if (six) return bid(hcp >= 16 || losingTrickCount(hand) <= 5 ? open.level + 2 : open.level + 1, six);
      return bid(open.level + 1, O);
    }
    return PASS;
  }

  /** Responder's second turn: accept/decline an invitation or place the game. */
  function responderRebid(): Call {
    const open = opening as BidCall;
    const O = open.strain;
    const myFirst = myBids[0]!;
    const P = partnerBids.at(-1)!;
    const total = hcp + shortnessPoints(hand);
    const agreed = myFirst.strain;

    // Opener invited by jump-raising the suit we agreed. Accept with our
    // maximum — in a major that's 4M; in a minor 4m is still a partscore
    // (opener passes it), so game is 3NT with a flat hand or 5m otherwise.
    if (P.strain === O && O !== 'notrump' && P.level === 3 && lengthIn(hand, O as StandardSuit) >= 3) {
      if (total >= 8) {
        if (isMajor(O)) return bid(4, O);
        return isBalanced(hand) ? bid(3, 'notrump') : bid(5, O);
      }
      return PASS;
    }
    // Opener invited in notrump (2NT).
    if (P.strain === 'notrump' && P.level === 2) {
      if (hcp >= 8) return bid(3, 'notrump');
      return PASS;
    }
    // Opener raised our new suit. Continue to game/invite by combined strength.
    if (P.strain === agreed && agreed !== 'notrump' && P.level > myFirst.level) {
      if (P.level >= (isMajor(agreed) ? 4 : 5)) return PASS; // already game
      if (P.level === 3) {
        // Accept the invite: 4M in a major; in a minor 4m is a dead
        // partscore (opener passes it), so place game in 3NT or 5m.
        if (total < 8) return PASS;
        if (isMajor(agreed)) return bid(4, agreed);
        return isBalanced(hand) ? bid(3, 'notrump') : bid(5, agreed);
      }
      if (total >= 12) return isMajor(agreed) ? bid(4, agreed) : (isBalanced(hand) ? bid(3, 'notrump') : bid(5, agreed));
      if (total >= 10) return bid(3, agreed);
      return PASS;
    }
    // Opener rebid notrump (1NT).
    if (P.strain === 'notrump' && P.level === 1) {
      if (hcp >= 13) return bid(3, 'notrump');
      if (hcp >= 11) return bid(2, 'notrump');
      return PASS;
    }
    // Opener rebid a suit (their own or a second). Raise a fit or bid notrump.
    if (P.strain !== 'notrump') {
      const fitLen = lengthIn(hand, P.strain as StandardSuit);
      if (fitLen >= 3 && total >= 12 && P.level < (isMajor(P.strain) ? 4 : 5)) {
        return isMajor(P.strain) ? bid(4, P.strain) : bid(5, P.strain);
      }
      if (hcp >= 13 && noShortSuit(hand)) return bid(3, 'notrump');
    }
    return responderPlacesGame();
  }

  /**
   * Responder's backstop: with game values opposite partner's bidding — 13+
   * opposite any opening, 8+ opposite a jump rebid of opener's own suit
   * (16–18) — never pass a partscore. Game in our own six-card major, in
   * partner's major with three-card support, 3NT, or five of partner's minor.
   * Before this, a 14-count with seven hearts passed partner's jump to 3♣.
   */
  function responderPlacesGame(): Call {
    const open = opening as BidCall;
    const P = partnerBids.at(-1)!;
    if (!sb || sb.by !== partnerSeat) return PASS;
    const atGame = sb.strain === 'notrump' ? sb.level >= 3 : sb.level >= (isMajor(sb.strain) ? 4 : 5);
    if (atGame) return PASS;
    const partnerJumped = P.strain === open.strain && P.level === open.level + 2 && partnerBids.length >= 2;
    if (hcp < (partnerJumped ? 8 : game(13))) return PASS;
    const ownMajor = longMajorSix(hand);
    if (ownMajor) return bid(4, ownMajor);
    for (const b of [...partnerBids].reverse()) {
      if (isMajor(b.strain) && lengthIn(hand, b.strain as StandardSuit) >= 3) return bid(4, b.strain);
    }
    if (legal({ kind: 'bid', level: 3, strain: 'notrump' })) return bid(3, 'notrump');
    if (P.strain !== 'notrump' && !isMajor(P.strain) && lengthIn(hand, P.strain as StandardSuit) >= 3) return bid(5, P.strain);
    return PASS;
  }

  /**
   * Opener's second call when partner has not bid but an opponent has (an
   * overcall, a takeout double and its advance). Before this, opener went
   * silent: a 17-count with six spades passed out a 2♣ advance.
   *   • partner doubled (negative): bid an unbid four-card major, rebid a
   *     five-card suit, else notrump
   *   • 6+ in the opening suit: rebid it (to the three level with 16+)
   */
  function openerInCompetition(): Call {
    if (!sb || teamOf(partnerships, sb.by) === mySide) return PASS;
    const O = (opening as BidCall).strain;
    if (O === 'notrump' || (opening as BidCall).level !== 1) return PASS;
    const cheapest = (strain: Strain): BidCall | null => {
      const c = cheapestLegalInStrain(strain, 1);
      return c && c.kind === 'bid' ? c : null;
    };
    const partnerLast = [...phase.calls].reverse().find((c) => c.seat === partnerSeat)?.call ?? null;
    if (partnerLast?.kind === 'double' && sb.by !== partnerSeat) {
      for (const M of MAJORS) {
        if (M === sb.strain || M === O || lengthIn(hand, M) < 4) continue;
        const c = cheapest(M);
        if (c && c.level <= 2) return c;
      }
      const own = cheapest(O);
      if (own && own.level <= 2 && lengthIn(hand, O as StandardSuit) >= 5) return own;
      const nt = cheapest('notrump');
      if (nt && nt.level <= 2) return nt;
      return own && own.level <= 2 ? own : PASS;
    }
    if (lengthIn(hand, O as StandardSuit) >= 6) {
      const own = cheapest(O);
      if (own && (own.level <= 2 || (own.level === 3 && hcp >= compete(16)))) return own;
    }
    return PASS;
  }
  };
}

/** The default (Standard-persona) bidder. Existing call sites import this. */
export const bridgeBidder = makeBridgeBidder();

/** Strain ordering, low → high (clubs 0 … notrump 4); shared with auction.ts. */
