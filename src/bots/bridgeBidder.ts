// A SANE, competent Bridge bidder (STAGE6_BRIDGE_PLAN.md D6).
//
// The use case is four humans playing online with bots filling empty seats, so
// the bar is a partner who bids like a solid club player: opens sound hands,
// finds the fit, and — the part that actually matters — bids the GAMES and
// SLAMS the partnership has the values for instead of dying in a partscore.
//
// The system is light Standard American, point-count driven:
//
//   Opening (no bid yet)
//     • 15–17 balanced → 1NT      • 20–21 balanced → 2NT
//     • 13+            → 1 of the longest suit
//     • 5–10 with a good six-card ♦/♥/♠ → a weak two
//
//   Responding (partner opened, opponents silent) — responder is CAPTAIN and
//   places the contract by strength, jumping straight to game with game values
//   rather than making one timid raise and hoping:
//     • fit + 6–9 → single raise · +10–12 → limit raise · +13 → game
//     • over 1NT: 3NT to play, 2NT to invite, Stayman with a four-card major
//     • no fit, game values → 3NT; else a natural new suit / 1NT response
//
//   Opener's rebid shows extra strength the opening hid (a single raise or 1NT
//   response leaves opener 13–21): jump to / invite game with 17+, accept a
//   limit raise with 14+. Invitations are then accepted or declined by the
//   invitee's own maximum, so 25+ combined reliably lands in game.
//
// Layered conventions (each fires only in its exact sequence and always
// degrades to a legal call, so the auction can never be illegal or run away —
// the engine also caps it via the consecutive-pass counter):
//
//   • Weak-two openings (2♦/2♥/2♠, good six-card suit, 5–10 HCP).
//   • Stayman over 1NT — responder asks with a four-card major, opener answers,
//     responder places. Implemented for BOTH seats.
//   • Blackwood — a bot answers partner's 4NT ace-ask with the standard step
//     (5♣ = 0/4, 5♦ = 1, 5♥ = 2, 5♠ = 3), so a human can drive it.
//
// Everything here is deterministic from the visible auction + this seat's hand;
// there is no per-match options channel, so the conventions are always on.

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

/** The longest 6+ card major (for a natural jump to game / rebid), or null. */
function longMajorSix(hand: readonly Card[]): StandardSuit | null {
  for (const s of MAJORS) if (lengthIn(hand, s) >= 6) return s;
  return null;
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
  const PASS: Call = { kind: 'pass' };

  const legal = (call: Call): boolean => isLegalCall(phase, call, mySide, partnerships);
  const safe = (call: Call): Call => (legal(call) ? call : PASS);
  const bid = (level: number, strain: Strain): Call => safe({ kind: 'bid', level: level as Level, strain });

  const pair = partnerships[mySide];
  const partnerSeat: SeatIndex = pair[0] === seat ? pair[1] : pair[0];
  const seatBids = (s: SeatIndex): BidCall[] =>
    phase.calls.filter((c) => c.seat === s && isBid(c.call)).map((c) => c.call as BidCall);
  const myBids = seatBids(seat);
  const partnerBids = seatBids(partnerSeat);
  const myLastBid = myBids.at(-1) ?? null;
  const iHaveBid = myBids.length > 0;
  const sb = phase.standingBid;

  // Our side's opening = the first bid our partnership made this auction.
  const ourSeatedBids = phase.calls.filter((c) => teamOf(partnerships, c.seat) === mySide && isBid(c.call));
  const opening: BidCall | null = (ourSeatedBids[0]?.call as BidCall | undefined) ?? null;
  const openerSeat: SeatIndex | null = ourSeatedBids[0]?.seat ?? null;
  const iAmOpener = openerSeat === seat;
  const partnerOpened = openerSeat === partnerSeat;

  // ── Convention continuations ────────────────────────────────────────────
  // Checked before everything else because they own their exact sequences and
  // must fire on the correct round regardless of the constructive tree below.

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
    return PASS;
  }

  // ── Opening: no bid has been made yet ────────────────────────────────────
  if (sb === null) {
    if (isBalanced(hand) && hcp >= 15 && hcp <= 17) return bid(1, 'notrump');
    if (isBalanced(hand) && hcp >= 20 && hcp <= 21) return bid(2, 'notrump');
    if (hcp >= 13) return bid(1, longestSuit(hand));
    // Weak two: a good six-card ♦/♥/♠ suit on sub-opening values.
    if (hcp >= 5 && hcp <= 10) {
      const suit = weakTwoSuit(hand);
      if (suit) return bid(2, suit);
    }
    return PASS;
  }

  // Did OUR side open the auction (the very first bid was ours)?
  const firstBid = phase.calls.find((c) => isBid(c.call));
  const weOpened = firstBid ? teamOf(partnerships, firstBid.seat) === mySide : false;

  // ── Constructive auction: our side opened ────────────────────────────────
  // Responder captains; opener rebids to show the strength the opening hid. The
  // tree runs even if an opponent later overcalls — every branch goes through
  // the legal-or-pass wrappers, so interference that jumps the auction past our
  // intended call simply turns it into a pass rather than an illegal bid. This
  // keeps a partnership with the values from going silent the moment RHO speaks.
  if (opening && weOpened) {
    if (partnerOpened && !iHaveBid) return respondToOpening();
    if (iAmOpener && partnerBids.length > 0) return openerRebid();
    if (partnerOpened && iHaveBid) return responderRebid();
    // I opened and partner has not bid yet: nothing more to describe.
    return PASS;
  }

  // ── Competitive / overcall ───────────────────────────────────────────────
  // Opponents opened. Support partner's overcall with a fit, make one overcall,
  // else pass. Bounded to a single action per seat so the auction can't run away.
  if (iHaveBid) return PASS;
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
  // Opponents own the contract. Overcall our longest suit: cheaply on opening
  // values, or higher (3-level) on a good six-card suit — so a preemptive weak
  // two doesn't shut us out of our own long suit.
  const suit = longestSuit(hand);
  const suitLen = lengthIn(hand, suit);
  const cheapest = legalCalls(phase, mySide, partnerships)
    .filter((c): c is BidCall => c.kind === 'bid' && c.strain === suit)
    .sort((a, b) => a.level - b.level)[0];
  if (cheapest) {
    if (hcp >= 12 && cheapest.level <= 2) return cheapest;
    if (hcp >= 13 && cheapest.level === 3 && suitLen >= 6) return cheapest;
  }
  return PASS;

  // ─── Constructive helpers (closures over hand/hcp/bid/safe) ──────────────

  /** A 4+ card suit higher-ranking than `over` that can be shown at the 1-level. */
  function newSuitAtOneLevel(over: Strain): StandardSuit | null {
    let best: StandardSuit | null = null;
    let bestLen = 3; // require ≥ 4
    for (const s of STANDARD_SUITS) {
      if (strainRank(s) <= strainRank(over)) continue; // must be biddable ABOVE partner's suit at level 1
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
    let bestLen = 4; // require ≥ 5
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

  /** Responder's first action opposite partner's uncontested opening. */
  function respondToOpening(): Call {
    const open = opening as BidCall;
    const O = open.strain;

    // Opposite 1NT (15–17): place notrump by strength, Stayman with a major.
    if (open.level === 1 && O === 'notrump') {
      if (hcp >= 8 && hasFourCardMajor(hand)) return bid(2, 'clubs'); // Stayman
      if (hcp >= 16) return bid(6, 'notrump'); // ~31–34 combined → small slam
      if (hcp >= 10) return bid(3, 'notrump'); // ~25+ → game
      if (hcp >= 8) return bid(2, 'notrump');  // ~23–24 → invite
      return PASS;
    }
    // Opposite 2NT (20–21): 3NT to play, 6NT with slam values.
    if (open.level === 2 && O === 'notrump') {
      if (hcp >= 11) return bid(6, 'notrump'); // ~31+ combined
      if (hcp >= 5) return bid(3, 'notrump');  // ~25+ combined
      return PASS;
    }
    // Opposite a weak two (preemptive, 5–10): raise to game only with a real fit
    // + values, otherwise leave the preempt alone.
    if (open.level === 2 && O !== 'clubs') {
      const support = lengthIn(hand, O as StandardSuit);
      if (support >= 3 && hcp >= 15) return bid(4, O);
      if (hcp >= 16 && isBalanced(hand)) return bid(3, 'notrump');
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

    // An eight-card+ fit (4-card support, or 3-card support for a major): raise
    // by strength. Responder is captain and jumps straight to the right level.
    // Length points count once a fit is found, so a shapely hand drives game.
    const fit = support >= 4 || (isMajor(O) && support >= 3);
    if (fit) {
      if (total >= 19) return isMajor(O) ? bid(6, O) : bid(6, 'notrump'); // slam zone
      if (total >= 13) return isMajor(O) ? bid(4, O) : (isBalanced(hand) ? bid(3, 'notrump') : bid(5, O));
      if (total >= 10) return bid(3, O); // limit raise (invitational)
      // Single raise: normal 6+ HCP, or a distributional raise on a big fit — a
      // five-card+ fit with a few points is worth keeping alive (partner may
      // have a monster) and costs almost nothing.
      if (hcp >= 6 || support >= 5) return bid(2, O);
      return PASS;
    }

    // No fit: show a new suit (natural, forcing) or place in notrump by strength.
    if (hcp >= 6) {
      const oneLevel = newSuitAtOneLevel(O);
      if (oneLevel) return bid(1, oneLevel);
    }
    if (hcp >= 13) return bid(3, 'notrump'); // game values, no fit → notrump game
    if (hcp >= 11) {
      const twoLevel = newSuitAtTwoLevel(O);
      if (twoLevel) return bid(2, twoLevel); // a natural two-over-one
      return bid(2, 'notrump');              // invitational notrump
    }
    if (hcp >= 6) return bid(1, 'notrump');  // 6–10 notrump response
    return PASS;
  }

  /** Opener's rebid after partner has responded (uncontested). */
  function openerRebid(): Call {
    const open = opening as BidCall;
    const O = open.strain;
    const P = partnerBids.at(-1)!; // partner's latest response
    const total = hcp + shortnessPoints(hand);

    // Partner raised my suit. Push on with extras the opening hid.
    if (P.strain === O && O !== 'notrump' && P.level > open.level) {
      if (P.level === 2) {
        // Single raise (6–9). Game with a big hand, invite with a good one.
        if (total >= 18) return isMajor(O) ? bid(4, O) : (noShortSuit(hand) ? bid(3, 'notrump') : bid(5, O));
        if (total >= 16) return bid(3, O); // game invitation
        return PASS;
      }
      if (P.level === 3) {
        // Limit raise (10–12). Accept game with a good hand (a fit upgrades 13).
        if (total >= 13) return isMajor(O) ? bid(4, O) : (noShortSuit(hand) ? bid(3, 'notrump') : bid(5, O));
        return PASS;
      }
      return PASS; // partner already forced to game
    }

    // Partner responded 1NT (6–10). Only move with real extras.
    if (P.level === 1 && P.strain === 'notrump') {
      if (hcp >= 18) {
        const six = longMajorSix(hand);
        return six ? bid(4, six) : bid(3, 'notrump');
      }
      if (hcp >= 16) return bid(2, 'notrump'); // invite
      return PASS;
    }

    // Partner invited in notrump (2NT). Accept with a maximum.
    if (P.level === 2 && P.strain === 'notrump') {
      if (hcp >= 14) return bid(3, 'notrump');
      return PASS;
    }

    // Partner made a jump / game bid already: respect it.
    if (P.level >= 3) return PASS;

    // Partner bid a new suit R (natural, forcing). Support it, rebid notrump, or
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
        if (hcp >= 18) return bid(2, 'notrump'); // strong balanced rebid
        const nt1 = bid(1, 'notrump');           // minimum balanced rebid…
        return nt1.kind === 'bid' ? nt1 : bid(2, 'notrump'); // …at the cheapest legal notrump
      }
      // Distributional: rebid a six-card suit, else the opening suit cheaply.
      const six = longMajorSix(hand) ?? (lengthIn(hand, O as StandardSuit) >= 6 ? (O as StandardSuit) : null);
      if (six) return bid(hcp >= 16 ? open.level + 2 : open.level + 1, six);
      return bid(open.level + 1, O);
    }
    return PASS;
  }

  /** Responder's second turn: accept/decline an invitation or place the game. */
  function responderRebid(): Call {
    const open = opening as BidCall;
    const O = open.strain;
    const myFirst = myBids[0]!;
    const P = partnerBids.at(-1)!; // opener's rebid
    const total = hcp + shortnessPoints(hand);

    // Opener invited by raising the suit we agreed (jump to 3 of a major/minor).
    // Accept with our maximum for the bid we already made.
    const agreed = myFirst.strain; // the suit/notrump we showed first
    if (P.strain === O && O !== 'notrump' && P.level === 3 && lengthIn(hand, O as StandardSuit) >= 3) {
      // We had made a single raise (6–9); accept game at the top of the range.
      if (total >= 8) return bid(4, O);
      return PASS;
    }
    // Opener invited in notrump (2NT) after our 1NT/2-level action.
    if (P.strain === 'notrump' && P.level === 2) {
      if (hcp >= 8) return bid(3, 'notrump');
      return PASS;
    }
    // Opener raised our new suit. Continue to game/invite by combined strength.
    if (P.strain === agreed && agreed !== 'notrump' && P.level > myFirst.level) {
      if (P.level >= (isMajor(agreed) ? 4 : 5)) return PASS; // already game
      if (P.level === 3) return total >= 8 ? bid(4, agreed) : PASS; // accept invite
      // Simple raise from opener (min): drive game with game values.
      if (total >= 12) return isMajor(agreed) ? bid(4, agreed) : (isBalanced(hand) ? bid(3, 'notrump') : bid(5, agreed));
      if (total >= 10) return bid(3, agreed); // invite
      return PASS;
    }
    // Opener rebid notrump (1NT). Place game / invite by our strength.
    if (P.strain === 'notrump' && P.level === 1) {
      if (hcp >= 13) return bid(3, 'notrump');
      if (hcp >= 11) return bid(2, 'notrump');
      return PASS;
    }
    // Opener rebid a suit (their own or a second). Raise a fit or bid notrump
    // with game values; otherwise rest.
    if (P.strain !== 'notrump') {
      const fitLen = lengthIn(hand, P.strain as StandardSuit);
      if (fitLen >= 3 && total >= 12 && P.level < (isMajor(P.strain) ? 4 : 5)) {
        return isMajor(P.strain) ? bid(4, P.strain) : bid(5, P.strain);
      }
      if (hcp >= 13 && noShortSuit(hand)) return bid(3, 'notrump');
    }
    return PASS;
  }
}

/** Strain ordering, low → high (clubs 0 … notrump 4). Local to avoid a module import cycle. */
function strainRank(s: Strain): number {
  return s === 'clubs' ? 0 : s === 'diamonds' ? 1 : s === 'hearts' ? 2 : s === 'spades' ? 3 : 4;
}
