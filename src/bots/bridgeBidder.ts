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
//   • Strong 2♣: 2♦ is the negative reply (0–7); 8+ bids a suit or 2NT.
//   • Blackwood 4NT (ask + answer + placement) and the 5NT king-ask for grands;
//     4NT over a natural notrump auction is read as quantitative, not Blackwood.
//   • Takeout doubles of an opponent's opening, with a mandatory advance.
//
// Everything is deterministic from the visible auction + this seat's hand. The
// conventions are always on; a side whose agreements (`ctx.agreements`) name the
// Forcing 1♣ bids its openings and 1♣ auctions through bridgeForcingClub.ts and
// everything else here. What each call means, in words, is bridgeExplain.ts.

import type { Call, Card, Partnerships, SeatedCall, SeatIndex, StandardSuit, Strain } from '../core/types.js';
import { CROSS_TABLE, STANDARD_SUITS, teamOf } from '../core/types.js';
import type { BotContext } from './types.js';
import { isLegalCall, legalCalls, strainRank } from '../modules/auction.js';
import { type BridgePersona, personaAt, STANDARD_PERSONA } from './bridgePersona.js';
import { systemOf } from './bridgeSystems.js';
import { auctionView, cheapestLevel, contestedBeforeFirstBid, firstBidOverInterference, jumpedAt, stopperIn } from './bridgeAuctionView.js';
import { forcingClubCall } from './bridgeForcingClub.js';
import { type Shown, blackwoodStep, blackwoodTrump, countsFromStep, describeCall, partnerForces, quantitativeAccept, shownBy } from './bridgeExplain.js';
import { type SimCandidate, simulateContracts } from './bridgeSimulate.js';
import { ddsReady } from '../modules/ddsSolver.js';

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

const PARTNERSHIPS: Partnerships = CROSS_TABLE;

/**
 * The audit's probe (bench/bridge-bid-audit.ts): called when a call the rules
 * chose was no longer legal and became a pass. A bot that passes for that
 * reason has not judged the hand; the audit counts how often it happens.
 */
/** Responder rebids a six-card suit over opener's rebid when there is no game. */
const RESPONDER_REBIDS_SIX = true;
/** Opener's reopening double (off until the duplicate A/B says it pays). */
const REOPENING_DOUBLE = false;

let overtakenHook: ((intended: Call, ctx: BotContext) => void) | null = null;
export function setOvertakenHook(fn: ((intended: Call, ctx: BotContext) => void) | null): void {
  overtakenHook = fn;
}

const isBid = (c: Call): c is BidCall => c.kind === 'bid';

/**
 * Build a bidder for a given playing-style persona. The returned function reads
 * the auction off ctx.state.phase and returns a legal call (pass on anything
 * uncertain). The persona's dials shade the opening / game / slam / competitive
 * thresholds; `STANDARD_PERSONA` (all neutral) is the tuned baseline.
 */
export interface BridgeBidderOptions {
  /**
   * Review final placements by simulation (bridgeSimulate.ts) when DDS is
   * loaded. Off by default: the Strategist turns it on (botKits.ts
   * strategistBridgeCall); the field's tables and the samplers' re-bid checks
   * stay plain, so they cost no solver time.
   */
  readonly simulate?: boolean;
  /** Sampled deals per reviewed decision. */
  readonly samples?: number;
}

export function makeBridgeBidder(persona: BridgePersona = STANDARD_PERSONA, options: BridgeBidderOptions = {}): (ctx: BotContext) => Call {
  const rules = makeRuleBidder(persona);
  if (options.simulate !== true) return rules;
  const plain = makeBridgeBidder(persona, { simulate: false });
  const samples = options.samples ?? 16;
  return function bridgeBidder(ctx: BotContext): Call {
    const call = rules(ctx);
    if (!ddsReady() || ctx.state.phase.kind !== 'auction') return call;
    return reviewPlacement(ctx, call, persona, plain, samples) ?? call;
  };
}

/**
 * The simulation's review of a final placement (bridgeSimulate.ts): the rule
 * bidder's call and its alternatives, each scored in IMPs on deals that fit
 * the auction. Returns a different call only when it wins by a margin (0.3
 * IMPs a board, 0.2 for Dasher, 0.4 for Anchor), or null to keep the rule call.
 */
function reviewPlacement(ctx: BotContext, call: Call, persona: BridgePersona, plain: (ctx: BotContext) => Call, samples: number): Call | null {
  const { state, seat, def } = ctx;
  if (state.phase.kind !== 'auction') return null;
  const phase = state.phase;
  const partnerships = def.partnerships ?? PARTNERSHIPS;
  const mySide = teamOf(partnerships, seat);
  const partnerSeat = ((seat + 2) % 4) as SeatIndex;
  const calls = phase.calls;
  // Our side has bid twice, and nothing is doubled (opponents' bids are fine:
  // the candidates are our own contracts, scored undoubled).
  if (phase.doubling !== 'none') return null;
  const ours = calls.filter((c) => c.call.kind === 'bid' && teamOf(partnerships, c.seat) === mySide);
  if (ours.length < 2) return null;
  // Never in the middle of a convention: partner's last call and my call must be natural.
  const lastPartner = [...calls].reverse().find((c) => c.seat === partnerSeat);
  if (lastPartner) {
    const i = calls.lastIndexOf(lastPartner);
    if (describeCall(calls, i, ctx.agreements, partnerships).alert) return null;
  }
  if (describeCall([...calls, { seat, call }], calls.length, ctx.agreements, partnerships).alert) return null;

  const legalNow = (c: Call): boolean => isLegalCall(phase, c, mySide, partnerships);
  const firstToBid = (strain: Strain): SeatIndex => {
    const f = calls.find((c) => c.call.kind === 'bid' && c.call.strain === strain && teamOf(partnerships, c.seat) === mySide);
    return f ? f.seat : seat;
  };
  const gameLevel = (strain: Strain): Level => (strain === 'notrump' ? 3 : strain === 'hearts' || strain === 'spades' ? 4 : 5);
  const cand = (level: Level, strain: Strain): SimCandidate | null => {
    const bidCall: Call = { kind: 'bid', level, strain };
    return legalNow(bidCall) ? { level, strain, declarer: firstToBid(strain), call: bidCall } : null;
  };
  const sb = phase.standingBid;
  const list: SimCandidate[] = [];
  if (call.kind === 'pass') {
    // Passing partner's partscore: or raise it to game.
    if (!sb || sb.by !== partnerSeat || sb.level >= gameLevel(sb.strain)) return null;
    list.push({ level: sb.level, strain: sb.strain, declarer: firstToBid(sb.strain), call });
    const g = cand(gameLevel(sb.strain), sb.strain);
    if (g) list.push(g);
    if (sb.strain !== 'notrump' && sb.level <= 3) { const nt = cand(3, 'notrump'); if (nt) list.push(nt); }
  } else if (call.kind === 'bid') {
    const g = gameLevel(call.strain);
    if (call.level === g) {
      // A game: or the other game, or the small slam, or pass partner's partscore.
      list.push({ level: call.level, strain: call.strain, declarer: firstToBid(call.strain), call });
      if (sb && sb.by === partnerSeat && sb.level < gameLevel(sb.strain)) list.push({ level: sb.level, strain: sb.strain, declarer: firstToBid(sb.strain), call: { kind: 'pass' } });
      const slam = cand(6, call.strain);
      if (slam) list.push(slam);
      if (call.strain === 'notrump') {
        for (const s of STANDARD_SUITS) {
          // Another game only in a suit our side has shown together (both bid it, or a raise).
          const bidders = new Set(calls.filter((c) => c.call.kind === 'bid' && c.call.strain === s && teamOf(partnerships, c.seat) === mySide).map((c) => c.seat));
          if (bidders.size === 2) { const o = cand(gameLevel(s), s); if (o) list.push(o); }
        }
      } else {
        const nt = cand(3, 'notrump') ?? cand(4, 'notrump');
        if (nt && nt.level === 3) list.push(nt);
      }
    } else if (call.level === 6) {
      // A slam: or stop in game, or bid the grand.
      list.push({ level: 6, strain: call.strain, declarer: firstToBid(call.strain), call });
      const stop = cand(g, call.strain);
      if (stop) list.push(stop);
      const grand = cand(7, call.strain);
      if (grand) list.push(grand);
    } else return null;
  } else return null;
  if (list.length < 2) return null;

  const imps = simulateContracts(def, state, seat, ctx.rng, list, {
    samples,
    plainBidder: plain,
    agreements: ctx.agreements,
    partnerships,
  });
  if (!imps) return null;
  const margin = 0.3 - 0.1 * persona.slamShade;
  let best = 0;
  imps.forEach((v, k) => { if (v > imps[best]! ) best = k; });
  return best !== 0 && imps[best]! >= margin ? list[best]!.call : null;
}

function makeRuleBidder(persona: BridgePersona): (ctx: BotContext) => Call {
  const rules = makeTreeBidder(persona);
  return function bridgeBidder(ctx: BotContext): Call {
    const call = rules(ctx);
    if (call.kind !== 'pass') return call;
    return forcedCall(ctx) ?? call;
  };
}

/**
 * The bots keep their word: a pass of a call that the bot's own explanation
 * calls forcing (bridgeExplain.ts `partnerForces`) is replaced by a bid. The
 * tree below was written for auctions the bots bid among themselves; a human
 * partner bids sequences it has no branch for, and a tree that falls through
 * to "pass" there drops a forcing bid. The replacement is the most natural
 * legal call whose own explanation is true of this hand: a raise of partner's
 * suit, a long suit of one's own, notrump, a preference.
 */
function forcedCall(ctx: BotContext): Call | null {
  const { state, seat, def } = ctx;
  if (state.phase.kind !== 'auction') return null;
  const phase = state.phase;
  const partnerships = def.partnerships ?? PARTNERSHIPS;
  const calls = phase.calls;
  if (!partnerForces(calls, seat, ctx.agreements, partnerships)) return null;
  const mySide = teamOf(partnerships, seat);
  const hand = state.hands[seat];
  const hcp = highCardPoints(hand);
  const pc = calls[calls.length - 2]!.call;
  const sb = phase.standingBid;
  if (!sb) return null;
  // A double asks for a suit, but a hand full of their trumps passes for penalty.
  if (pc.kind === 'double' && sb.strain !== 'notrump') {
    const t = sb.strain;
    const honours = hand.filter((c) => c.suit === t && c.rank >= 11).length;
    if (lengthIn(hand, t) >= 5 || (lengthIn(hand, t) === 4 && honours >= 2)) return null;
  }
  const P: StandardSuit | null = pc.kind === 'bid' && pc.strain !== 'notrump' && !describeCall(calls, calls.length - 2, ctx.agreements, partnerships).alert ? pc.strain : null;
  const theirs = new Set<Strain>(calls.filter((c) => isBid(c.call) && teamOf(partnerships, c.seat) !== mySide).map((c) => (c.call as BidCall).strain));
  const stopped = [...theirs].every((x) => x === 'notrump' || stopperIn(hand, x));
  const flat = noShortSuit(hand);
  const scored: { call: Call; score: number }[] = [];
  for (const c of legalCalls(phase, mySide, partnerships)) {
    if (!isBid(c)) continue;
    const over = c.level - cheapestLevel(sb, c.strain); // 0 = the cheapest bid in this strain
    if (over > 0) continue;
    let score: number;
    if (c.strain === 'notrump') score = flat && stopped ? 6 : flat ? 2 : 0;
    else {
      const n = lengthIn(hand, c.strain);
      if (theirs.has(c.strain)) continue;
      if (c.strain === P) score = n >= 4 ? 9 : n === 3 ? 7 : n === 2 ? 3 : -2;
      else score = n >= 6 ? 8 : n === 5 ? 5 : n === 4 ? 4 : -4;
    }
    // Cheaper is better: every level costs.
    score -= 1.5 * Math.max(0, c.level - sb.level) + (c.level >= 4 ? 2 : 0);
    scored.push({ call: c, score });
  }
  scored.sort((a, b) => b.score - a.score);
  for (const { call } of scored) {
    const mm = describeCall([...calls, { seat, call }], calls.length, ctx.agreements, partnerships);
    if (mm.alert) continue;
    if (mm.hcp && (hcp < mm.hcp[0] || hcp > mm.hcp[1])) continue;
    if (STANDARD_SUITS.some((x) => lengthIn(hand, x) < (mm.minLength?.[x] ?? 0) || lengthIn(hand, x) > (mm.maxLength?.[x] ?? 13))) continue;
    return call;
  }
  return scored[0]?.call ?? null;
}

function makeTreeBidder(persona: BridgePersona): (ctx: BotContext) => Call {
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
  const safe = (call: Call): Call => {
    if (legal(call)) return call;
    overtakenHook?.(call, ctx);
    return PASS;
  };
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
  // A 1NT that started our side's bidding (an opening or a 1NT overcall), not a 1NT response or rebid.
  const sideBegan1NT = opening !== null && opening.level === 1 && opening.strain === 'notrump';
  const partnerOpened1NT = sideBegan1NT && partnerOpened;
  const iOpened1NT = sideBegan1NT && iAmOpener;

  // ── Slam machinery (Blackwood / quantitative 4NT / 5NT king-ask) ────────
  // Checked first: 4NT/5NT own their sequences regardless of the tree below.
  // Plain Blackwood (Jeff's choice, 2026-12-06): 4NT asks for aces, 5NT for
  // kings. What a 4NT asks is decided from the public calls alone
  // (blackwoodTrump in bridgeExplain.ts): aces with a suit agreed, or a
  // quantitative raise when partner has bid notrump and no suit is agreed.

  const calls = phase.calls;
  /** The calls before `who`'s most recent bid of `level`NT. */
  const callsBefore = (who: SeatIndex, level: number): readonly SeatedCall[] => {
    for (let i = calls.length - 1; i >= 0; i--) {
      const c = calls[i]!;
      if (c.seat === who && isBid(c.call) && c.call.level === level && c.call.strain === 'notrump') return calls.slice(0, i);
    }
    return calls;
  };
  const kingCount = hand.filter((c) => c.rank === 13).length;
  const hasCard = (t: StandardSuit, rank: number): boolean => hand.some((c) => c.suit === t && c.rank === rank);

  // Answer partner's 4NT.
  if (sb && sb.by === partnerSeat && sb.level === 4 && sb.strain === 'notrump') {
    const t = blackwoodTrump(callsBefore(partnerSeat, 4), partnerSeat, ctx.agreements, partnerships);
    if (t === null) {
      // Quantitative: accept with the top of the range my own calls showed.
      const my = shownBy(calls, seat, ctx.agreements, partnerships);
      return hcp >= quantitativeAccept(my.hcp) ? bid(6, 'notrump') : PASS;
    }
    return bid(5, blackwoodStep(aceCount(hand)));
  }
  // Answer partner's 5NT king-ask (only ever bid after Blackwood showed all four aces).
  if (sb && sb.by === partnerSeat && sb.level === 5 && sb.strain === 'notrump') {
    return bid(6, blackwoodStep(kingCount));
  }
  // Place the contract after partner answered MY 4NT.
  if (myLastBid && myLastBid.level === 4 && myLastBid.strain === 'notrump' &&
      sb && sb.by === partnerSeat && sb.level === 5 && sb.strain !== 'notrump') {
    const t = blackwoodTrump(callsBefore(seat, 4), seat, ctx.agreements, partnerships);
    if (t) {
      const partner = shownBy(callsBefore(seat, 4), partnerSeat, ctx.agreements, partnerships);
      const missing = 4 - aceCount(hand) - partnerAces(sb.strain);
      const trumps = lengthIn(hand, t) + Math.max(partner.len[t], 3);
      const combined = slamPoints(t, partner) + estimate(partner.hcp);
      // Sign off / place the slam in the agreed trump; the answer can sit above
      // 5-of-trump, so use the cheapest legal level in trump.
      if (missing >= 2) return cheapestLegalInStrain(t, 5) ?? PASS;
      if (missing === 1) return cheapestLegalInStrain(t, 6) ?? PASS;
      if (combined >= slam(36) && trumps >= 8) return bid(5, 'notrump'); // all four aces → ask for kings
      if (combined >= slam(35) && trumps >= 10 && hasCard(t, 13)) return bid(7, t);
      return cheapestLegalInStrain(t, 6) ?? PASS;
    }
  }
  // Place the grand after partner answered MY 5NT king-ask.
  if (myLastBid && myLastBid.level === 5 && myLastBid.strain === 'notrump' &&
      sb && sb.by === partnerSeat && sb.level === 6 && sb.strain !== 'notrump') {
    const t = blackwoodTrump(callsBefore(seat, 4), seat, ctx.agreements, partnerships);
    if (t) {
      // 6♣ = 0 or 4 kings: 4 only if that fits beside mine and partner's strength.
      const partner = shownBy(callsBefore(seat, 4), partnerSeat, ctx.agreements, partnerships);
      const options = countsFromStep(sb.strain).filter((k) => k + kingCount <= 4);
      const theirs = options.length > 1 && partner.hcp[0] >= 16 ? options.at(-1)! : (options[0] ?? 0);
      // Kings the grand needs: 3 for Standard, 2 for Dasher, 4 for Anchor, one
      // more when the trump king is not in my hand (it may be the one missing).
      const need = Math.min(4, 3 - persona.slamShade + (hasCard(t, 13) ? 0 : 1));
      if (kingCount + theirs >= need) return bid(7, t);
      // Small slam in trump. If the king response sits at/above 6-of-trump
      // (e.g. trump ♣, response 6♥), place 6NT rather than pass into the
      // response strain or overbid to a grand off a king.
      return legal({ kind: 'bid', level: 6, strain: t }) ? bid(6, t) : bid(6, 'notrump');
    }
  }

  // A completed Jacoby transfer: I opened 1NT and partner transferred into a major.
  const completedTransferMajor: StandardSuit | null =
    iOpened1NT && partnerBids.some((b) => b.level === 2 && b.strain === 'diamonds') && myBids.some((b) => b.level === 2 && b.strain === 'hearts')
      ? 'hearts'
      : iOpened1NT && partnerBids.some((b) => b.level === 2 && b.strain === 'hearts') && myBids.some((b) => b.level === 2 && b.strain === 'spades')
        ? 'spades'
        : null;

  // ── Notrump convention continuations (Stayman / Jacoby transfers) ─────────

  // Stayman, opener's rebid: I opened 1NT and partner answered 2♣.
  const systemOn = partnerBids.length === 1 && !contestedBeforeFirstBid(calls, partnerSeat, partnerships);
  if (systemOn && iOpened1NT && sb && sb.by === partnerSeat && sb.level === 2 && sb.strain === 'clubs') {
    if (lengthIn(hand, 'hearts') >= 4) return bid(2, 'hearts');
    if (lengthIn(hand, 'spades') >= 4) return bid(2, 'spades');
    return bid(2, 'diamonds');
  }
  // Jacoby transfer, opener completes: partner's 2♦ shows hearts, 2♥ shows spades.
  if (systemOn && iOpened1NT && sb && sb.by === partnerSeat && sb.level === 2 &&
      (sb.strain === 'diamonds' || sb.strain === 'hearts')) {
    return bid(2, sb.strain === 'diamonds' ? 'hearts' : 'spades');
  }
  // Stayman, responder's placement: I bid 2♣ and partner rebid 2♦/2♥/2♠.
  const mySystemOn = myBids.length === 1 && !contestedBeforeFirstBid(calls, seat, partnerships); // my first bid was not over their overcall
  const iBidStayman = mySystemOn && myLastBid?.level === 2 && myLastBid.strain === 'clubs';
  if (
    iBidStayman && partnerOpened1NT && sb && sb.by === partnerSeat && sb.level === 2 &&
    (sb.strain === 'diamonds' || sb.strain === 'hearts' || sb.strain === 'spades')
  ) {
    const shown = sb.strain;
    const major: StandardSuit | null = shown === 'hearts' || shown === 'spades' ? shown : null;
    if (major && lengthIn(hand, major) >= 4) {
      const st = slamTry();
      if (st) return st;
    }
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
    mySystemOn && myLastBid && myLastBid.level === 2 && (myLastBid.strain === 'diamonds' || myLastBid.strain === 'hearts');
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
  if (opened1NTMyself() && sb && sb.by === partnerSeat && contestedBeforeFirstBid(calls, partnerSeat, partnerships)) {
    if (partnerBids.length > 1) return PASS;
    // Partner bid naturally over their overcall (respondOverNotrumpInterference).
    if (sb.level === 3 && isMajor(sb.strain)) return lengthIn(hand, sb.strain as StandardSuit) >= 3 ? bid(4, sb.strain) : bid(3, 'notrump');
    if (sb.level === 2 && sb.strain === 'notrump') return hcp >= 16 ? bid(3, 'notrump') : PASS;
    return PASS;
  }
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

  // My Stayman or transfer was overcalled and partner passed: bid on naturally.
  if (partnerOpened1NT && myBids.length === 1 && sb && teamOf(partnerships, sb.by) !== mySide && mySystemOn && partnerBids.length === 1 &&
      myLastBid && myLastBid.level === 2 && myLastBid.strain !== 'notrump' && myLastBid.strain !== 'spades') {
    return respondOverNotrumpInterference(sb);
  }

  // A sacrifice (Dasher only): the opponents bid game over our fit.
  const sac = sacrifice();
  if (sac) return sac;

  // ── Opening: no bid has been made yet ────────────────────────────────────
  if (sb === null) {
    if (isBalanced(hand) && hcp >= 15 && hcp <= 17) return bid(1, 'notrump');
    if (isBalanced(hand) && hcp >= 20 && hcp <= 21) return bid(2, 'notrump');
    if (hcp >= 22) return bid(2, 'clubs'); // strong, artificial, game-forcing
    if (opensAtOneLevel()) return bid(1, openingSuit(hand));
    // Preempts. The persona's preempt dial moves the range and the suit:
    // Dasher preempts on 4–11 and, not vulnerable, a six-card suit at the
    // three level; Anchor wants two of the top three honours.
    const pre = persona.preemptShade;
    const vulNow = state.vulnerability ? (mySide === 0 ? state.vulnerability.ns : state.vulnerability.ew) : false;
    if (hcp >= 5 - Math.max(0, pre) && hcp <= 10 + Math.max(0, pre)) {
      const good = (x: StandardSuit): boolean => pre >= 0 || hand.filter((c) => c.suit === x && c.rank >= 12).length >= 2;
      const seven = sevenCardSuit(hand);
      if (seven && good(seven)) return bid(3, seven);       // preemptive 3-level opening
      const wk = weakTwoSuit(hand);
      if (wk && pre > 0 && !vulNow && lengthIn(hand, wk) >= 6 && hcp <= 8 && wk !== 'diamonds') return bid(3, wk); // Dasher: a six-card three-bid
      if (wk && good(wk)) return bid(2, wk);              // weak two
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
    // The slam check runs at every turn once the first response is made —
    // except where a call is owed: opener's answer to Jacoby 2NT and the
    // strong 2♣ opener's first rebid.
    const firstResponse = partnerOpened && !iHaveBid;
    const owesAnswer = iAmOpener && myBids.length === 1 && (jacobyAsked() || (opening.level === 2 && opening.strain === 'clubs'));
    // After the negative 2♦ to a strong 2♣ and one more call, responder has
    // told its story (0–7 and a fit or a suit): the opener is the captain.
    const negativeSaidAll = partnerOpened && opening.level === 2 && opening.strain === 'clubs' &&
      myBids.length >= 2 && myBids[0]!.level === 2 && myBids[0]!.strain === 'diamonds';
    if (!firstResponse && !owesAnswer && !negativeSaidAll) {
      const st = slamTry();
      if (st) return st;
      // Partner's four of a minor below game (a slam try, or opener's big
      // raise) and no slam here: sign off in five.
      // (After a strong 2♣ a four-level minor can be the opener's first
      // natural suit; that is strongTwoClubs' to answer.)
      const strong = opening.level === 2 && opening.strain === 'clubs';
      const namedBefore = [...partnerBids.slice(iAmOpener ? 0 : 1, -1), ...myBids.slice(iAmOpener ? 1 : 0)]
        .some((x) => x.strain === sb?.strain && !(x.level === 2 && x.strain === 'diamonds' && partnerOpened));
      if (sb && sb.by === partnerSeat && sb.level === 4 && (sb.strain === 'clubs' || sb.strain === 'diamonds') &&
          partnerBids.length >= 2 && !partnerSplintered() && (!strong || namedBefore)) {
        return bid(5, sb.strain);
      }
    }
    if (sb && teamOf(partnerships, sb.by) !== mySide && sb.level >= 3 && !firstResponse) {
      const pd = penaltyDouble();
      if (pd) return pd;
    }
    if (opening.level === 2 && opening.strain === 'clubs') return strongTwoClubs();
    if (partnerOpened && !iHaveBid) return respondToOpening();
    if (iAmOpener && partnerBids.length > 0) {
      const c = openerRebid();
      // The rebid was overtaken by their bid: compete, or pass (partner has another turn).
      if (c.kind === 'pass' && sb && teamOf(partnerships, sb.by) !== mySide && myBids.length === 1) return openerCompetes() ?? PASS;
      return c;
    }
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
  if (iHaveActed) return penaltyDouble() ?? PASS; // one action per seat keeps the auction bounded
  const sbSide = teamOf(partnerships, sb.by);
  if (sbSide === mySide) {
    // Partner overcalled / owns our side's contract. Raise a suit with a fit,
    // jumping to game with real values; otherwise pass.
    if (sb.strain !== 'notrump' && lengthIn(hand, sb.strain as StandardSuit) >= 3) {
      const total = hcp + shortnessPoints(hand);
      if (total >= 13 && isMajor(sb.strain) && sb.level < 4) return bid(4, sb.strain);
      // Four trumps and a weak hand: a preemptive jump raise (the Law of Total
      // Tricks) takes the opponents' room away.
      if (lengthIn(hand, sb.strain as StandardSuit) >= 4 && hcp <= 9 && sb.level <= 2 && persona.preemptShade >= 0) {
        const jump: Call = { kind: 'bid', level: (sb.level + 2) as Level, strain: sb.strain };
        if (legal(jump)) return jump;
      }
      if (hcp >= 6 && sb.level < 4) return bid(sb.level + 1, sb.strain);
    }
    if (sb.by === partnerSeat && sb.level === 1 && sb.strain === 'notrump') {
      if (hcp >= 8 && hasFourCardMajor(hand)) return bid(2, 'clubs');
      if (hcp >= 9) return bid(3, 'notrump');
      if (hcp >= 7) return bid(2, 'notrump');
    }
    return PASS;
  }
  // Partner overcalled in a suit and the next hand bid over it: raise with a
  // fit (to the two level on three trumps and 6+, to the three level on four).
  const partnerSuit = partnerBids.length === 1 && partnerBids[0]!.strain !== 'notrump' ? (partnerBids[0]!.strain as StandardSuit) : null;
  if (partnerSuit && !weOpened && openerSeat === partnerSeat && sb.strain !== partnerSuit) {
    const n = lengthIn(hand, partnerSuit);
    const c = cheapestBid(partnerSuit);
    if (c && n >= 3 && ((c.level <= 2 && hcp >= 6) || (c.level === 3 && n >= 4 && hcp >= 5))) return c;
  }
  // Opponents own the contract.
  const theirSuit = sb.strain;
  const afterOpening = sb.level === 1 && theirSuit !== 'notrump';
  // In the pass-out seat (the opening, then two passes) a little lighter keeps
  // the opponents from stealing the hand cheaply.
  const sbIndex = phase.calls.findIndex((c) => isBid(c.call) && c.seat === sb.by && (c.call as BidCall).level === sb.level && (c.call as BidCall).strain === sb.strain);
  const balancing = afterOpening && phase.calls.length - sbIndex === 3 && phase.calls.slice(sbIndex + 1).every((c) => c.call.kind === 'pass');
  const lighter = balancing ? 3 : 0;
  const stopper = (x: StandardSuit): boolean => stopperIn(hand, x);
  // 1NT overcall: balanced 15–18 with their suit stopped (11–14 balancing).
  if (afterOpening && isBalanced(hand) && stopper(theirSuit as StandardSuit) &&
      hcp >= 15 - lighter - persona.competeShade && hcp <= 18 - lighter && legal({ kind: 'bid', level: 1, strain: 'notrump' })) {
    return bid(1, 'notrump');
  }
  // Takeout double of a one-level suit opening: classic shape (short in their
  // suit, three or more in each other) with opening values, lighter in the
  // pass-out seat.
  if (afterOpening && hcp >= compete(13) - lighter &&
      lengthIn(hand, theirSuit as StandardSuit) <= 2 &&
      STANDARD_SUITS.filter((s) => s !== theirSuit).every((s) => lengthIn(hand, s) >= 3) &&
      legal({ kind: 'double' })) {
    return { kind: 'double' };
  }
  // Overcalls need a real suit: five or more cards.
  const suit = longestSuit(hand);
  const suitLen = lengthIn(hand, suit);
  const cheapest = legalCalls(phase, mySide, partnerships)
    .filter((c): c is BidCall => c.kind === 'bid' && c.strain === suit)
    .sort((a, b) => a.level - b.level)[0];
  if (cheapest && suit !== theirSuit) {
    const honours = hand.filter((c) => c.suit === suit && c.rank >= 10).length;
    // Weak jump overcall: six cards, 5–10 HCP (7+ vulnerable), one level higher
    // than needed. Not in the pass-out seat, where a jump shows a good hand.
    const vul = state.vulnerability ? (mySide === 0 ? state.vulnerability.ns : state.vulnerability.ew) : false;
    const wjoMin = (vul ? 7 : 5) - persona.preemptShade;
    if (afterOpening && !balancing && suitLen >= 6 && hcp >= wjoMin && hcp <= 10 && cheapest.level <= 2 && honours >= 2 - Math.max(0, persona.preemptShade)) {
      const jump: Call = { kind: 'bid', level: (cheapest.level + 1) as Level, strain: suit };
      if (legal(jump)) return jump;
    }
    if (suitLen >= 5) {
      if (cheapest.level === 1 && hcp >= compete(8) - lighter && (hcp >= 11 || honours >= 2)) return cheapest;
      if (cheapest.level === 2 && (hcp >= compete(11) - lighter || (hcp >= compete(10) - lighter && suitLen >= 6))) return cheapest;
      if (cheapest.level === 3 && hcp >= compete(13) && suitLen >= 6) return cheapest;
    }
  }
  return PASS;

  // ─── Helpers (closures over the auction + this hand) ──────────────────────

  /**
   * A sacrifice, for a persona that makes them: the opponents have bid a game
   * (not a slam) and our side has a nine-card fit (ten when both sides are
   * not vulnerable) and too little to beat it (21 or fewer HCP between us).
   * Never vulnerable against not; once per auction.
   */
  function sacrifice(): Call | null {
    if (!persona.sacrifices || !sb || teamOf(partnerships, sb.by) === mySide) return null;
    const gameAt = sb.strain === 'notrump' ? 3 : isMajor(sb.strain) ? 4 : 5;
    if (sb.level < gameAt || sb.level >= 6) return null;
    if (myBids.some((b) => b.level >= 5) || partnerBids.some((b) => b.level >= 5)) return null;
    const v = state.vulnerability;
    const weVul = v ? (mySide === 0 ? v.ns : v.ew) : false;
    const theyVul = v ? (mySide === 0 ? v.ew : v.ns) : false;
    if (weVul && !theyVul) return null;
    const partner = shownBy(phase.calls, partnerSeat, ctx.agreements, partnerships);
    if (hcp + estimate(partner.hcp) > 21) return null;
    for (const x of [...STANDARD_SUITS].reverse()) {
      if (!myBids.some((b) => b.strain === x) && !partnerBids.some((b) => b.strain === x)) continue;
      const trumps = lengthIn(hand, x) + partner.len[x];
      if (trumps < (theyVul && !weVul ? 9 : 10)) continue;
      const c = cheapestLegalInStrain(x, 5);
      if (c && c.kind === 'bid' && c.level === 5) return c;
    }
    return null;
  }

  /**
   * Penalty double: the opponents have bid to the three level or higher in a
   * suit after our side showed the balance of power (22+ HCP between us, by
   * my hand plus partner's shown range), and I hold their trumps: four cards,
   * or three with two honours. Only once, and never of a contract our side
   * could still be bidding toward.
   */
  function penaltyDouble(): Call | null {
    if (!sb || teamOf(partnerships, sb.by) === mySide || sb.strain === 'notrump' || sb.level < 3) return null;
    if (!legal({ kind: 'double' })) return null;
    const partner = shownBy(phase.calls, partnerSeat, ctx.agreements, partnerships);
    if (hcp + estimate(partner.hcp) < 22 - persona.competeShade) return null;
    const t = sb.strain as StandardSuit;
    const trumps = lengthIn(hand, t);
    const honours = hand.filter((c) => c.suit === t && c.rank >= 11).length;
    if (trumps >= 4 || (trumps === 3 && honours >= 2)) return { kind: 'double' };
    return null;
  }

  /** Partner's first bid came directly over an opponent's bid (a free bid, not a reply in our own system). */
  function partnerBidOverInterference(): boolean {
    return firstBidOverInterference(calls, partnerSeat, partnerships);
  }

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

  /**
   * A point estimate of a seat's HCP from the range its calls showed: the
   * middle of a narrow range, or three above the floor of a wide or open one
   * (an opening's 10–21 is usually 12–14, not 15–16).
   */
  function estimate(range: readonly [number, number]): number {
    const [lo, hi] = range;
    return hi - lo <= 6 ? (lo + hi) / 2 : lo + 3;
  }

  /**
   * My hand's value toward a slam in trump `t`, opposite what partner showed:
   * HCP, plus shortness when I hold three or more trumps (a void counts 5 with
   * four trumps, else 3; a singleton 3 with four, else 2; a doubleton 1), plus
   * a point per trump past five. Honours other than the ace facing partner's
   * shown shortness are wasted and do not count; a known shortness fit adds 2.
   */
  function slamPoints(t: StandardSuit, partner: Shown): number {
    const trumps = lengthIn(hand, t);
    let pts = hcp + Math.max(0, trumps - 5);
    if (trumps >= 3) {
      for (const s of STANDARD_SUITS) {
        if (s === t) continue;
        const n = lengthIn(hand, s);
        if (n === 0) pts += trumps >= 4 ? 5 : 3;
        else if (n === 1) pts += trumps >= 4 ? 3 : 2;
        else if (n === 2) pts += 1;
      }
    }
    for (const s of STANDARD_SUITS) {
      if (s === t || partner.maxLen[s] > 1) continue;
      const wasted = hand.filter((c) => c.suit === s && c.rank >= 11 && c.rank <= 13).reduce((x, c) => x + (HCP[c.rank] ?? 0), 0);
      pts += 2 - wasted;
    }
    return pts;
  }

  /**
   * Partner's aces from a Blackwood answer to my 4NT. 5♣ = 0 or 4: read 4
   * only when it fits beside mine and partner's shown strength holds it
   * (four aces = 16 HCP); otherwise 0, the safe read.
   */
  function partnerAces(step: Strain): number {
    const partner = shownBy(callsBefore4NT(), partnerSeat, ctx.agreements, partnerships);
    const options = countsFromStep(step).filter((k) => k + aceCount(hand) <= 4);
    return options.length > 1 && partner.hcp[0] >= 16 ? options.at(-1)! : (options[0] ?? 0);
  }

  /** The calls before my most recent 4NT. */
  function callsBefore4NT(): readonly SeatedCall[] {
    for (let i = phase.calls.length - 1; i >= 0; i--) {
      const c = phase.calls[i]!;
      if (c.seat === seat && c.call.kind === 'bid' && c.call.level === 4 && c.call.strain === 'notrump') return phase.calls.slice(0, i);
    }
    return phase.calls;
  }

  /** Partner's losing tricks, estimated from the HCP shown: 13 → 7, 16 → 6, 9 → 8, 4–5 → 9. */
  function partnerLosers(est: number): number {
    return Math.max(3, Math.min(10, Math.round(10.5 - est / 3.5)));
  }

  /**
   * My losing tricks with `t` as trumps: the standard count, less the losers
   * partner's shown singleton or void will ruff (all but one in that suit).
   */
  function fitLosers(t: StandardSuit, partner: Shown): number {
    let losers = losingTrickCount(hand);
    for (const s of STANDARD_SUITS) {
      if (s === t || partner.maxLen[s] > 1) continue;
      const ranks = hand.filter((c) => c.suit === s).map((c) => c.rank).sort((a, b) => b - a).slice(0, 3);
      const honours = ranks.length === 1 ? [14] : ranks.length === 2 ? [14, 13] : [14, 13, 12];
      const mine = ranks.filter((r) => !honours.includes(r)).length;
      losers -= Math.max(0, mine - 1);
    }
    return losers;
  }

  /**
   * The slam check, run at each turn of a constructive auction once the first
   * response is made: read partner's shown range and lengths (shownBy), find
   * an eight-card fit, and add up. With a fit and 33+ points between us
   * (shaded by the persona), ask for aces; with no fit and both hands
   * notrump-shaped, bid 6NT/7NT on the combined minimum or invite with a
   * quantitative 4NT. At most one 4NT/5NT per side, so it can never loop.
   */
  function slamTry(): Call | null {
    const ours = calls.filter((c) => teamOf(partnerships, c.seat) === mySide && isBid(c.call));
    if (ours.some((c) => (c.call as BidCall).level >= 6 || ((c.call as BidCall).strain === 'notrump' && (c.call as BidCall).level >= 4))) return null;
    if (sb && sb.level >= 5) return null;
    const partner = shownBy(calls, partnerSeat, ctx.agreements, partnerships);
    const pEst = estimate(partner.hcp);
    // A weak two or a preempt has told its story: partner is the captain.
    if (iAmOpener && opening && opening.level >= 2 && opening.strain !== 'notrump' && !(opening.level === 2 && opening.strain === 'clubs')) return null;
    // Partner placed a game after hearing my hand: move on only with real extras.
    const me = shownBy(calls, seat, ctx.agreements, partnerships);
    const lastBidBy = (who: SeatIndex): number => {
      for (let i = calls.length - 1; i >= 0; i--) if (calls[i]!.seat === who && isBid(calls[i]!.call)) return i;
      return -1;
    };
    const partnerSpokeLast = lastBidBy(partnerSeat) > lastBidBy(seat);
    const placedGame = !!sb && sb.by === partnerSeat && partnerSpokeLast && (sb.strain === 'notrump' ? sb.level >= 3 : sb.level >= (isMajor(sb.strain) ? 4 : 5));
    // (Not a 2♣ opener facing a positive reply: 22 opposite 8 is slam country,
    // and responder's raise to game was the only raise there was room for.)
    const strongFacingPositive = iAmOpener && !!opening && opening.level === 2 && opening.strain === 'clubs' && partner.hcp[0] >= 8;
    if (placedGame && iHaveBid && hcp < estimate(me.hcp) + 2 && !strongFacingPositive) return null;
    const fourNT: Call = { kind: 'bid', level: 4, strain: 'notrump' };
    const asks = (): StandardSuit | null => blackwoodTrump(calls, seat, ctx.agreements, partnerships);

    // The best eight-card fit I can see (majors first, then length).
    // A self-sufficient suit of mine (six or more, at most one loser in its
    // top three cards, seven cards for that one) plays opposite a doubleton.
    const selfSufficient = (x: StandardSuit): boolean => {
      const n = lengthIn(hand, x);
      if (n < 6) return false;
      const top = hand.filter((c) => c.suit === x).map((c) => c.rank).sort((a, b) => b - a).slice(0, 3);
      const losers = top.filter((r) => ![14, 13, 12].includes(r)).length;
      return losers === 0 || (losers === 1 && n >= 7);
    };
    let fit: StandardSuit | null = null;
    for (const s of [...STANDARD_SUITS].reverse()) {
      const theirs = selfSufficient(s) ? Math.max(partner.len[s], 2) : partner.len[s];
      const total = lengthIn(hand, s) + theirs;
      if (total >= 8 && (theirs >= 3 || selfSufficient(s)) && (fit === null || total > lengthIn(hand, fit) + Math.max(partner.len[fit], selfSufficient(fit) ? 2 : 0))) fit = s;
    }
    if (fit) {
      const combined = slamPoints(fit, partner) + pEst;
      // Losing-trick count: tricks ≈ 24 − my losers − partner's (estimated from
      // the strength shown: ~7 for an opener, ~9 for a single raise). It finds
      // the shapely 27–29 HCP slams that point count misses, so it needs a
      // floor of high cards (the persona moves it) and Blackwood checks aces.
      // A raise of my suit is worth a loser more than its high cards say
      // (single raise ≈ 9 losers, limit raise ≈ 8) unless it showed its shortness.
      const raised = pEst < 10 && myBids.some((b) => b.strain === fit) && STANDARD_SUITS.every((x) => partner.maxLen[x] > 1);
      const tricks = 24 - fitLosers(fit, partner) - partnerLosers(pEst) + (raised ? 1 : 0);
      const narrow = partner.hcp[0] >= 10 || partner.hcp[1] - partner.hcp[0] <= 9;
      // Twelve LTC tricks make slam only about a third of the time at double
      // dummy; thirteen, or twelve with 29+ points, is worth bidding.
      // A partner limited to 7 HCP (the negative reply to a strong 2♣) must have
      // shown support: the count assumes a fit, and a self-sufficient suit
      // opposite a doubleton is not one.
      const fitShown = partner.hcp[1] > 7 || partner.len[fit] >= 3;
      const byLtc = persona.ltcSlams && narrow && fitShown && (tricks >= 13 || (tricks >= 12 && combined >= slam(29))) && hcp + pEst >= slam(25);
      if (combined < slam(31) && !byLtc) return null;
      if (legal(fourNT) && asks() === fit) return fourNT;
      // 4NT would not ask for this suit: name it at the four level first (a
      // forcing slam try that agrees it), when that is below game.
      const four: Call = { kind: 'bid', level: 4, strain: fit };
      if (!isMajor(fit) && legal(four) && !myBids.some((b) => b.level === 4 && b.strain === fit)) return four;
      // Or 4NT is past: bid the slam on a clear surplus.
      if (combined >= slam(35)) return cheapestLegalInStrain(fit, 6);
      return null;
    }
    // No fit: notrump slams need the HCP between two notrump-shaped hands.
    // (A singleton ace or king is no bar to notrump.)
    const nearlyFlat = STANDARD_SUITS.every((x) => lengthIn(hand, x) >= 2 || (lengthIn(hand, x) === 1 && hand.some((c) => c.suit === x && c.rank >= 13)));
    if (!partner.naturalNT || !nearlyFlat) return null;
    const lo = hcp + partner.hcp[0];
    const hi = hcp + partner.hcp[1];
    if (lo >= slam(37)) return bid(7, 'notrump');
    if (lo >= slam(33) || hcp + pEst >= slam(34)) return bid(6, 'notrump');
    if (hi >= slam(33) && hcp + pEst >= slam(32) && legal(fourNT) && asks() === null) return fourNT;
    return null;
  }

  /** Responder's splinter in `short` facing a 1♥/1♠ opening: a double jump (3♠ / 4♣ / 4♦ / 4♥). */
  function splinterCall(major: Strain, short: StandardSuit): Call {
    const level = strainRank(short) > strainRank(major) ? 3 : 4;
    return { kind: 'bid', level: level as Level, strain: short };
  }

  /** Partner's first response to my 1♥/1♠ opening was a splinter. */
  function partnerSplintered(): boolean {
    const o = opening;
    const first = partnerBids[0];
    if (!o || !iAmOpener || o.level !== 1 || !isMajor(o.strain) || !first || first.strain === 'notrump' || first.strain === o.strain) return false;
    if (contestedBeforeFirstBid(calls, partnerSeat, partnerships)) return false; // a jump over their overcall is natural
    const sp = splinterCall(o.strain, first.strain);
    return sp.kind === 'bid' && sp.level === first.level;
  }

  /** I opened 1♥/1♠ and partner's only bid is Jacoby 2NT. */
  function jacobyAsked(): boolean {
    const o = opening;
    return !!o && iAmOpener && o.level === 1 && isMajor(o.strain) && partnerBids.length === 1 &&
      partnerBids[0]!.level === 2 && partnerBids[0]!.strain === 'notrump' && !contestedBeforeFirstBid(calls, partnerSeat, partnerships);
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

  /** A 5+ card (or `min`+) suit lower-ranking than `over` (a natural two-level response). */
  function newSuitAtTwoLevel(over: Strain, min = 5): StandardSuit | null {
    let best: StandardSuit | null = null;
    let bestLen = min - 1;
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
    // The next hand bid over the double: no call is owed, so a hand with no
    // four-card suit to show passes.
    const rhoCall = calls.at(-1)?.call;
    if (rhoCall && isBid(rhoCall) && (bestLen < 4 || hcp < 5)) return PASS;
    // Jump the response with invitational+ values and a real suit.
    if (hcp >= 11 && bestLen >= 4 && cheapest.level < 7) {
      const jump: Call = { kind: 'bid', level: (cheapest.level + 1) as Level, strain: best };
      if (legal(jump)) return jump;
    }
    return cheapest;
  }


  /** The cheapest legal bid in `strain`, as a bid (or null). */
  function cheapestBid(strain: Strain): BidCall | null {
    const c = cheapestLegalInStrain(strain, 1);
    return c && c.kind === 'bid' ? c : null;
  }

  /**
   * Responder's call when an opponent has bid over partner's one-level suit
   * opening (an overcall, a jump overcall, their 1NT). The uncontested tree's
   * calls are mostly gone by then, and "the call I meant is no longer legal"
   * is not a reason to pass: before this a responder with 18 points passed
   * 1♦ – (2♥), and one with A K Q J x x of spades passed 1♦ – (3♣).
   *
   *   • their 1NT: double for penalty with 10+; under that, raise with a fit
   *     or bid a five-card suit to play (not forcing)
   *   • a fit: raise by strength to the level still open
   *   • a five-card suit with the values for its level (6+ at the one level,
   *     10+ at the two level, 12+ at the three level): bid it, forcing
   *   • a four-card unbid major that cannot be shown: the negative double
   *     (6+ / 8+ / 10+ over a one / two / three-level overcall)
   *   • their suit stopped: 1NT 7–10, 2NT 11–12, 3NT 13+
   *   • 12+ and nothing else: the double, on values
   * A 1♣ opening of a side playing the Forcing 1♣ may be short, so a raise
   * of it wants five.
   */
  function respondOverOvercall(open: BidCall, rho: { level: number; strain: Strain }): Call {
    const O = open.strain as StandardSuit;
    const T = rho.strain;
    const L = rho.level;
    const fcClub = systemOf(ctx.agreements, mySide) === 'forcingClub' && O === 'clubs';
    const supNeed = isMajor(O) ? 3 : fcClub ? 5 : 4;
    const support = lengthIn(hand, O);
    const dbl: Call = { kind: 'double' };
    const own = cheapestBid(O);

    if (T === 'notrump') {
      if (hcp >= 10 && legal(dbl)) return dbl;
      if (support >= supNeed && hcp >= 5 && own && own.level <= 2) return own;
      const suit = longestSuit(hand);
      const c = suit === O ? null : cheapestBid(suit);
      if (c && c.level <= 2 && lengthIn(hand, suit) >= 5 && hcp >= 5) return c;
      return PASS;
    }

    // A suit of my own, with the values to show it at the level it costs.
    const showable = (x: StandardSuit): BidCall | null => {
      if (x === O || x === T) return null;
      const c = cheapestBid(x);
      const n = lengthIn(hand, x);
      if (!c) return null;
      if (c.level === 1) return n >= 4 && hcp >= 6 ? c : null;
      if (c.level === 2) return n >= 5 && hcp >= 10 ? c : null;
      if (c.level === 3) return n >= 5 && hcp >= 12 ? c : null;
      return null;
    };
    const suits = [...STANDARD_SUITS].sort((a, b) => lengthIn(hand, b) - lengthIn(hand, a) || strainRank(b) - strainRank(a));
    const majors = MAJORS.filter((M) => M !== O && M !== T && lengthIn(hand, M) >= 4);
    const fiveMajor = MAJORS.map(showable).find((c) => c && lengthIn(hand, c.strain as StandardSuit) >= 5) ?? null;
    const atOne = majors.map(showable).find((c) => c && c.level === 1) ?? null;
    const negMin = L === 1 ? 6 : L === 2 ? 8 : 10;
    const negative = L <= 3 && majors.length > 0 && !atOne && hcp >= negMin && legal(dbl);
    // Opposite a minor, a major comes before a raise (as without the overcall).
    if (!isMajor(O)) {
      if (fiveMajor) return fiveMajor;
      if (atOne) return atOne;
      if (negative) return dbl;
    }

    if (support >= supNeed && own) {
      const total = hcp + shortnessPoints(hand);
      const ltc = losingTrickCount(hand);
      const gameValues = total >= game(13) || (isMajor(O) && ltc <= 7 && hcp >= 8);
      const limitValues = total >= 10 || (isMajor(O) && ltc <= 8 && hcp >= 6);
      if (isMajor(O)) {
        if (gameValues && own.level <= 4) return bid(4, O);
        if (limitValues && own.level <= 3) return bid(3, O);
      } else {
        if (gameValues && stopperIn(hand, T) && noShortSuit(hand) && legal({ kind: 'bid', level: 3, strain: 'notrump' })) return bid(3, 'notrump');
        if (total >= 15 && !noShortSuit(hand) && own.level <= 5) return bid(5, O);
        if (limitValues && hcp <= 12 && own.level <= 3) return bid(3, O);
      }
      const weak = (hcp >= 6 || support >= 5) && (own.level <= 2 || (own.level === 3 && (hcp >= 8 || support >= supNeed + 1)));
      if (weak && hcp <= 12) return own;
      if (hcp < 12) return PASS;
      // 13+ with a minor fit and no game to bid: the double below, on values.
    }

    if (fiveMajor) return fiveMajor;
    if (negative) return dbl;
    const five = suits.map(showable).find((c) => c && lengthIn(hand, c.strain as StandardSuit) >= 5);
    if (five) return five;
    const four = suits.map(showable).find((c) => !!c);
    if (four) return four;
    if (stopperIn(hand, T)) {
      if (hcp >= game(13) && L <= 3 && legal({ kind: 'bid', level: 3, strain: 'notrump' })) return bid(3, 'notrump');
      if (hcp >= 11 && hcp <= 12 && legal({ kind: 'bid', level: 2, strain: 'notrump' })) return bid(2, 'notrump');
      if (hcp >= 7 && hcp <= 10 && legal({ kind: 'bid', level: 1, strain: 'notrump' })) return bid(1, 'notrump');
    }
    if (hcp >= 12 && L <= 3 && lengthIn(hand, T) <= 3 && legal(dbl)) return dbl;
    return PASS;
  }

  /**
   * Responder's call when an opponent has bid a suit over partner's 1NT.
   * Stayman and the transfers are off (their bid has usually taken them);
   * everything is natural: a six-card major to game, a five-card major at the
   * three level forcing, 3NT with their suit stopped (or 13+), a penalty
   * double with 10+ and no better call, 2NT to invite, two of a major to play.
   */
  function respondOverNotrumpInterference(rho: { level: number; strain: Strain }): Call {
    const T = rho.strain;
    if (T === 'notrump' || rho.level > 3) return PASS;
    const dbl: Call = { kind: 'double' };
    const major = MAJORS.filter((M) => M !== T && lengthIn(hand, M) >= 5).sort((a, b) => lengthIn(hand, b) - lengthIn(hand, a))[0] ?? null;
    if (major && lengthIn(hand, major) >= 6 && hcp >= 8 && legal({ kind: 'bid', level: 4, strain: major })) return bid(4, major);
    if (major && hcp >= 10 && legal({ kind: 'bid', level: 3, strain: major })) return bid(3, major);
    if (hcp >= 10) {
      if ((stopperIn(hand, T) || hcp >= 13) && legal({ kind: 'bid', level: 3, strain: 'notrump' })) return bid(3, 'notrump');
      if (legal(dbl)) return dbl;
    }
    if (major && legal({ kind: 'bid', level: 2, strain: major })) return bid(2, major);
    if (hcp >= 8 && stopperIn(hand, T) && legal({ kind: 'bid', level: 2, strain: 'notrump' })) return bid(2, 'notrump');
    return PASS;
  }

  /** Responder's first action opposite partner's opening (interference allowed). */
  function respondToOpening(): Call {
    const open = opening as BidCall;
    const O = open.strain;

    // I made a negative double and partner has answered it: raise a major
    // partner named, place a notrump game, or stop.
    const myCalls = phase.calls.filter((c) => c.seat === seat && c.call.kind !== 'pass');
    if (myCalls.length === 1 && myCalls[0]!.call.kind === 'double') {
      if (!sb || sb.by !== partnerSeat) return PASS;
      const P = sb;
      const total = hcp + shortnessPoints(hand);
      if (P.strain !== 'notrump' && isMajor(P.strain) && P.strain !== O && lengthIn(hand, P.strain as StandardSuit) >= 4 && P.level < 4) {
        if (total >= 12) return bid(4, P.strain);
        if (total >= 10 && P.level < 3) return bid(3, P.strain);
        return PASS;
      }
      // Game values: 3NT with their suit stopped, else game in partner's
      // major with three, a raise of partner's suit, or 3NT all the same.
      if (hcp >= 12 && P.level <= 3) {
        const theirs = calls.find((c) => isBid(c.call) && teamOf(partnerships, c.seat) !== mySide)!.call as BidCall;
        const three: Call = { kind: 'bid', level: 3, strain: 'notrump' };
        if (theirs.strain !== 'notrump' && stopperIn(hand, theirs.strain) && legal(three)) return three;
        if (P.strain !== 'notrump' && lengthIn(hand, P.strain as StandardSuit) >= 4 && P.level < 4) return bid(P.level + 1, P.strain);
        if (P.level <= 2 && legal(three)) return three;
      }
      return PASS;
    }
    const rho = sb && teamOf(partnerships, sb.by) !== mySide ? sb : null;
    // Partner (the opener) doubled their suit again for takeout: pick a suit,
    // or pass for penalty with their suit.
    const partnerLast = [...calls].reverse().find((c) => c.seat === partnerSeat)?.call ?? null;
    if (rho && partnerLast?.kind === 'double' && myCalls.length === 0 && (O === 'notrump' || rho.strain === 'notrump')) return PASS; // penalty
    if (rho && partnerLast?.kind === 'double' && myCalls.length === 0) {
      const t = rho.strain as StandardSuit;
      const honours = hand.filter((c) => c.suit === t && c.rank >= 11).length;
      if (lengthIn(hand, t) >= 5 || (lengthIn(hand, t) === 4 && honours >= 2)) return PASS;
      return advanceTakeout();
    }
    // An opponent has bid over partner's one-level opening: the free bids.
    if (rho && open.level === 1) return O === 'notrump' ? respondOverNotrumpInterference(rho) : respondOverOvercall(open, rho);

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
    // With three-card major support and 16+, show a suit first and support
    // later: the immediate raises are all limited.
    const fit = support >= 4 || (isMajor(O) && support >= 3 && hcp < 16);
    if (fit) {
      // Losers opposite a ~7-loser opener: 7 → game in a major, 8 → limit raise.
      const ltc = losingTrickCount(hand);
      if (isMajor(O) && support >= 4) {
        // Splinter: a double jump in a side suit shows 4+ support, 10–15 and a
        // singleton or void there, so opener can judge how well the hands fit.
        const short = STANDARD_SUITS.find((s) => s !== O && lengthIn(hand, s) <= 1);
        if (short && hcp >= 10 && hcp <= 15) {
          const sp = splinterCall(O, short);
          if (legal(sp)) return sp;
        }
        // Jacoby 2NT: 4+ support and 13+ HCP, forcing to game; opener describes.
        if (hcp >= 13) return bid(2, 'notrump');
      }
      if (total >= game(13) || (isMajor(O) && ltc <= 7 && hcp >= 8)) return isMajor(O) ? bid(4, O) : (isBalanced(hand) && hcp < 16 ? bid(3, 'notrump') : bid(5, O));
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
    // 16+ and no fit: a forcing new suit (four cards will do) keeps the
    // auction low so the slam check can look next turn; 3NT would end it.
    if (hcp >= 16) {
      const strong = newSuitAtTwoLevel(O, 4);
      if (strong) return bid(2, strong);
    }
    // Game values: a five-card suit goes in first (two over one); 3NT is for
    // flat hands with every suit at least a doubleton.
    if (hcp >= game(13)) {
      const five = newSuitAtTwoLevel(O);
      if (five) return bid(2, five);
      if (noShortSuit(hand)) return bid(3, 'notrump');
      const four = newSuitAtTwoLevel(O, 4);
      if (four) return bid(2, four);
      return bid(3, 'notrump');
    }
    if (hcp >= 11) {
      const twoLevel = newSuitAtTwoLevel(O);
      if (twoLevel) return bid(2, twoLevel); // a natural two-over-one
      // Over a major 2NT is Jacoby, so an invitation goes through the longer minor.
      if (isMajor(O)) return bid(2, lengthIn(hand, 'diamonds') > lengthIn(hand, 'clubs') ? 'diamonds' : 'clubs');
      return bid(2, 'notrump');              // invitational notrump
    }
    if (hcp >= 6) return bid(1, 'notrump');  // 6–10 notrump response
    return PASS;
  }

  /**
   * The strong 2♣ auction (our side opened 2♣). The opening forces to game.
   *
   * Responder's first call: 2♦ is NEGATIVE, 0–7 HCP, and says nothing about
   * diamonds (Jeff's choice, 2026-12-09; before that it was a waiting bid of
   * any strength, so opener never learned whether responder held 0 or 12).
   * With 8+ responder is positive: a five-card major (2♥ / 2♠), a long minor
   * (3♣ / 3♦: six cards, or five in an unbalanced hand), else 2NT.
   *
   * Opener's rebid describes the hand: over a positive suit a raise with
   * three, else notrump when balanced (the cheapest with 22–24, a jump with
   * 25+) or the longest suit. After a negative, responder raises opener's suit
   * slowly with 4–7 and jumps to game with a bust, shows a five-card suit of
   * its own, or bids 3NT. Every later turn goes on to game (`placeGame`): the
   * one stop below it is 2♣ – 2♦ – 2NT passed on 0–2 HCP.
   */
  function strongTwoClubs(): Call {
    const gameIn = (s: Strain): number => (s === 'notrump' ? 3 : isMajor(s) ? 4 : 5);
    const P = partnerBids.at(-1) ?? null;
    // My first call since the opening (a pass before partner opened does not count).
    const openedAt = calls.findIndex((c) => c.seat === openerSeat && isBid(c.call));
    const firstTurn = !calls.some((c, i) => i > openedAt && c.seat === seat);
    const partnerNegative = partnerBids[0]?.level === 2 && partnerBids[0].strain === 'diamonds';
    const iWasNegative = myBids[0]?.level === 2 && myBids[0].strain === 'diamonds';

    // Responder's first call.
    if (partnerOpened && firstTurn) {
      if (hcp >= 8) {
        const s = longestSuit(hand);
        const n = lengthIn(hand, s);
        if (isMajor(s) ? n >= 5 : n >= 6 || (n === 5 && !isBalanced(hand))) return bid(isMajor(s) ? 2 : 3, s);
        return bid(2, 'notrump');
      }
      return bid(2, 'diamonds');
    }

    // Opener's first rebid: describe the hand.
    if (iAmOpener && myBids.length === 1) {
      const X = P && !partnerNegative && P.strain !== 'notrump' ? P.strain : null; // responder's positive suit
      if (X && lengthIn(hand, X) >= 3) return bid(P!.level + 1, X);
      if (isBalanced(hand)) {
        if (P && P.level === 3) return hcp >= 25 ? bid(6, 'notrump') : bid(3, 'notrump'); // over 3♣ / 3♦
        if (P && P.strain === 'notrump') return hcp >= 25 ? bid(6, 'notrump') : bid(3, 'notrump'); // over the positive 2NT
        return hcp >= 25 ? bid(3, 'notrump') : bid(2, 'notrump');
      }
      const s = longestSuit(hand);
      return cheapestLegalInStrain(s, 2) ?? PASS;
    }

    // From here the auction is ours only while partner holds the standing bid.
    if (!sb || sb.by !== partnerSeat || !P) return PASS;
    const below = sb.level < gameIn(sb.strain);

    /** Go on to game: the agreed suit, a major fit, 3NT, or the longest suit. */
    const placeGame = (): Call => {
      if (!below) return PASS;
      if (P.strain !== 'notrump') {
        const sup = lengthIn(hand, P.strain);
        // I have bid the suit too (the 2♣ opening and the 2♦ negative are artificial).
        const agreed = myBids.slice(iAmOpener || iWasNegative ? 1 : 0).some((x) => x.strain === P.strain);
        if (agreed || sup >= 3) return cheapestLegalInStrain(P.strain, gameIn(P.strain)) ?? PASS;
      }
      const three = bid(3, 'notrump');
      if (three.kind !== 'pass') return three;
      const mine = longestSuit(hand);
      return cheapestLegalInStrain(mine, gameIn(mine)) ?? PASS;
    };

    if (partnerOpened) {
      // Responder's second call after the negative.
      if (iWasNegative && myBids.length === 1) {
        if (P.strain === 'notrump') {
          if (P.level >= 3) return PASS; // opener showed 25+ and placed the game
          return hcp <= 2 ? PASS : bid(3, 'notrump'); // 22–24: the one stop below game
        }
        const sup = lengthIn(hand, P.strain);
        const gameAt = gameIn(P.strain);
        if (sup >= 3) {
          // A slow raise shows 4–7; the jump to game a bust (fast arrival).
          if (hcp >= 4 && P.level + 1 < gameAt) return bid(P.level + 1, P.strain);
          return bid(gameAt, P.strain);
        }
        // No fit: a five-card suit of my own below 3NT, else 3NT.
        const own = longestSuit(hand);
        if (own !== P.strain && lengthIn(hand, own) >= 5) {
          const c = cheapestLegalInStrain(own, 2);
          if (c && isBid(c) && c.level <= 3) return c;
        }
        return placeGame();
      }
      // Responder's second call after a positive.
      if (myBids.length === 1) {
        const mySuit = myBids[0]!.strain !== 'notrump' ? (myBids[0]!.strain as StandardSuit) : null;
        if (P.strain === 'notrump') {
          // Opener is balanced: add up, whatever my shape (the slam check
          // leaves an unbalanced hand, and a game it reads as placed, alone).
          const partner = shownBy(calls, partnerSeat, ctx.agreements, partnerships);
          if (hcp + partner.hcp[0] >= slam(33)) return bid(6, 'notrump');
          const fourNT: Call = { kind: 'bid', level: 4, strain: 'notrump' };
          if (hcp + estimate(partner.hcp) >= slam(32) && legal(fourNT) && blackwoodTrump(calls, seat, ctx.agreements, partnerships) === null) return fourNT;
          if (mySuit && isMajor(mySuit) && lengthIn(hand, mySuit) >= 6) return cheapestLegalInStrain(mySuit, 4) ?? PASS;
          return placeGame();
        }
        if (mySuit && P.strain === mySuit) return placeGame(); // raised, and no slam: game
        if (lengthIn(hand, P.strain) >= 3) {
          const gameAt = gameIn(P.strain);
          return bid(Math.min(P.level + 1, gameAt), P.strain);
        }
        if (mySuit && lengthIn(hand, mySuit) >= 6) {
          const c = cheapestLegalInStrain(mySuit, 2);
          if (c && isBid(c) && c.level <= (isMajor(mySuit) ? 4 : 3)) return c; // a minor stays below 3NT
        }
        return placeGame();
      }
      return placeGame();
    }

    // Opener's later calls (the slam check has looked).
    if (P.strain === 'notrump') {
      // Responder chose notrump: a six-card major plays better in the suit.
      const mine = longestSuit(hand);
      if (P.level === 3 && isMajor(mine) && lengthIn(hand, mine) >= 6 && myBids.slice(1).some((x) => x.strain === mine)) return bid(4, mine);
      return placeGame();
    }
    return placeGame();
  }

  /** Opener's rebid after partner has responded (uncontested). */
  function openerRebid(): Call {
    const open = opening as BidCall;
    const O = open.strain;
    const P = partnerBids.at(-1)!;
    const total = hcp + shortnessPoints(hand);
    // A notrump opening has said it all; its conventions were answered above.
    if (open.strain === 'notrump') return PASS;
    // Partner doubled their notrump for penalty, or made a bid to play over it.
    const first = partnerBids[0]!;
    if (partnerBids.length === 1 && partnerBidOverInterference() && theirNotrumpBefore(first) && first.strain !== O) {
      return runFromMisfit(first.strain as StandardSuit) ?? PASS;
    }

    // Jacoby 2NT: show a singleton or void (3 of it), else strength —
    // 3M 18+, 3NT 15–17, 4M a minimum.
    if (jacobyAsked() && myBids.length === 1) {
      const short = STANDARD_SUITS.find((s) => s !== O && lengthIn(hand, s) <= 1);
      if (short) return bid(3, short);
      if (hcp >= 18) return bid(3, O);
      if (hcp >= 15) return bid(3, 'notrump');
      return bid(4, O);
    }
    // After Jacoby or a splinter the slam check has spoken: settle in game.
    const partnerJacoby = partnerBids[0]?.level === 2 && partnerBids[0].strain === 'notrump' && isMajor(O) && open.level === 1 && !contestedBeforeFirstBid(calls, partnerSeat, partnerships);
    if ((partnerSplintered() || partnerJacoby) && O !== 'notrump') {
      return sb && sb.by === partnerSeat && sb.level >= 4 && sb.strain === O ? PASS : cheapestLegalInStrain(O, 4) ?? PASS;
    }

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
        // Partner's limit raise shows 10–12 support points; game needs ~25
        // combined, so accept with 14+ and decline with a dead-minimum
        // opener. (game(13) was tautological — every opener satisfied it by
        // construction, so the PASS below was dead code and 3-level limit
        // raises played identically to game raises.)
        if (total >= game(14) || (isMajor(O) && losingTrickCount(hand) <= 6)) return isMajor(O) ? bid(4, O) : (noShortSuit(hand) ? bid(3, 'notrump') : bid(5, O));
        return PASS;
      }
      return PASS; // partner placed the game (the slam check has already looked)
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

    // Partner raised the second suit I showed: game by strength.
    const mySecond = myBids.slice(1).find((b) => b.strain === P.strain && b.strain !== 'notrump' && b.strain !== O);
    if (mySecond && P.level > mySecond.level && sb && sb.by === partnerSeat) {
      const gameAt = isMajor(P.strain) ? 4 : 5;
      if (P.level >= gameAt) return PASS;
      const jumped = P.level >= mySecond.level + 2;
      if (total >= (jumped ? game(14) : game(18))) return isMajor(P.strain) ? bid(4, P.strain) : (noShortSuit(hand) ? bid(3, 'notrump') : bid(5, P.strain));
      if (!jumped && total >= 16 && P.level + 1 < gameAt) return bid(P.level + 1, P.strain);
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
      // A second suit: four or more cards in a suit neither of us has bid.
      const second = STANDARD_SUITS.filter((x) => x !== O && x !== R && lengthIn(hand, x) >= 4)
        .sort((a, b) => lengthIn(hand, b) - lengthIn(hand, a) || strainRank(b) - strainRank(a))[0];
      const secondAt = second ? cheapestLegalInStrain(second, 1) : null;
      const secondLevel = secondAt?.kind === 'bid' ? secondAt.level : 8;
      // 19+: a jump shift, forcing to game, so a big hand is never passed out.
      if (second && hcp >= 19 && P.level === 1 && secondLevel < 4) {
        const jump: Call = { kind: 'bid', level: (secondLevel + 1) as Level, strain: second };
        if (legal(jump)) return jump;
      }
      // Up the line: a four-card suit that fits in at the one level.
      if (second && secondAt && secondLevel === 1 && hcp <= 18) return secondAt;
      // Notrump, but not over a suit of theirs I cannot stop.
      const theirSuits = calls.filter((c) => teamOf(partnerships, c.seat) !== mySide && isBid(c.call) && c.call.strain !== 'notrump').map((c) => (c.call as BidCall).strain as StandardSuit);
      if (noShortSuit(hand) && theirSuits.every((x) => stopperIn(hand, x))) {
        if (hcp >= 18) return bid(2, 'notrump');
        const nt1 = bid(1, 'notrump');
        return nt1.kind === 'bid' ? nt1 : bid(2, 'notrump'); // cheapest legal notrump
      }
      const six = longMajorSix(hand) ?? (lengthIn(hand, O as StandardSuit) >= 6 ? (O as StandardSuit) : null);
      if (six) {
        const want: Call = { kind: 'bid', level: (hcp >= 16 || losingTrickCount(hand) <= 5 ? open.level + 2 : open.level + 1) as Level, strain: six };
        if (legal(want)) return want;
        // Their bid took the cheap rebid: the suit one level up, to the three level.
        const up = cheapestBid(six);
        return up && up.level <= 3 ? up : safe(want);
      }
      // A second suit at the two level: below the opening suit at any strength
      // up to 18; above it (a reverse) only with 16+.
      if (second && secondAt && secondLevel === 2 && hcp <= 18 && (strainRank(second) < strainRank(O) || hcp >= 16)) return secondAt;
      const own = cheapestBid(O);
      if (own && own.level === open.level + 1) return own;
      // The cheap rebid is gone (their bid, or partner's bid over it, took it).
      return runFromMisfit(R as StandardSuit) ?? bid(open.level + 1, O);
    }
    return PASS;
  }

  /** The opponents bid notrump before partner's bid `b` (so it was to play, not forcing). */
  function theirNotrumpBefore(b: BidCall): boolean {
    const i = calls.findIndex((c) => c.seat === partnerSeat && c.call === b);
    return calls.slice(0, Math.max(0, i)).some((c) => teamOf(partnerships, c.seat) !== mySide && isBid(c.call) && c.call.strain === 'notrump');
  }

  /**
   * Partner bid suit `R` and my cheap rebid is not available. With a void or
   * singleton in it and a second five-card suit, show that suit (partner can
   * pass, or go back to the first); with six of my own, rebid them. Up to the
   * three level. Otherwise null: pass a bid that is not forcing.
   */
  function runFromMisfit(R: StandardSuit): Call | null {
    const O = (opening as BidCall).strain as StandardSuit;
    if (lengthIn(hand, R) <= 1) {
      const second = STANDARD_SUITS.filter((x) => x !== O && x !== R && lengthIn(hand, x) >= 5)
        .sort((a, b) => lengthIn(hand, b) - lengthIn(hand, a))[0];
      const c = second ? cheapestBid(second) : null;
      if (c && c.level <= 3) return c;
    }
    if (lengthIn(hand, O) >= 6 && lengthIn(hand, R) <= 2) {
      const c = cheapestBid(O);
      if (c && c.level <= 3) return c;
    }
    return null;
  }

  /**
   * Opener's rebid when the next hand bid over partner's response and took the
   * call the rebid rules chose. Partner has another turn, so a minimum passes;
   * but four-card support for partner's suit competes one level higher (to the
   * three level with 14+), a six-card suit is rebid (at the three level with
   * 15+), and 18+ balanced with their suit stopped bids notrump.
   */
  function openerCompetes(): Call | null {
    const open = opening as BidCall;
    const O = open.strain;
    const P = partnerBids.at(-1)!;
    if (O === 'notrump' || !sb || sb.strain === 'notrump') return null;
    if (P.strain !== 'notrump' && P.strain !== O && lengthIn(hand, P.strain) >= 4) {
      const c = cheapestBid(P.strain);
      if (c && (c.level <= 2 || (c.level === 3 && hcp >= 14))) return c;
    }
    if (lengthIn(hand, O as StandardSuit) >= 6) {
      const c = cheapestBid(O);
      if (c && (c.level <= 2 || (c.level === 3 && hcp >= 15))) return c;
    }
    if (hcp >= 18 && noShortSuit(hand) && stopperIn(hand, sb.strain)) {
      const c = cheapestBid('notrump');
      if (c && c.level <= 3) return c;
    }
    return null;
  }

  /** Responder's second turn: accept/decline an invitation or place the game. */
  function responderRebid(): Call {
    const open = opening as BidCall;
    const O = open.strain;
    const myFirst = myBids[0]!;
    const P = partnerBids.at(-1)!;
    const total = hcp + shortnessPoints(hand);
    const agreed = myFirst.strain;

    // I bid Jacoby 2NT and the slam check passed: game in opener's major.
    if (myFirst.level === 2 && myFirst.strain === 'notrump' && open.level === 1 && isMajor(O) && myBids.length === 1 && !contestedBeforeFirstBid(calls, seat, partnerships)) {
      if (sb && sb.by === partnerSeat && sb.strain === O && sb.level >= 4) return PASS;
      return cheapestLegalInStrain(O, 4) ?? PASS;
    }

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
    // Opener showed a second suit: with four of a major there, raise by strength.
    if (P.strain !== 'notrump' && P.strain !== O && isMajor(P.strain) && lengthIn(hand, P.strain as StandardSuit) >= 4 && P.level <= 2 && partnerBids.length === 2) {
      if (total >= 12) return bid(4, P.strain);
      if (total >= 10) return bid(3, P.strain);
      return bid(P.level + 1, P.strain);
    }
    // Opener rebid a suit (their own or a second). Raise a fit or bid notrump.
    if (P.strain !== 'notrump') {
      const fitLen = lengthIn(hand, P.strain as StandardSuit);
      if (fitLen >= 3 && total >= 12 && P.level < (isMajor(P.strain) ? 4 : 5)) {
        return isMajor(P.strain) ? bid(4, P.strain) : bid(5, P.strain);
      }
      if (hcp >= 13 && noShortSuit(hand)) return bid(3, 'notrump');
    }
    const placed = responderPlacesGame();
    if (placed.kind !== 'pass') return placed;
    // No game: a six-card suit of my own is rebid rather than left in
    // opener's second suit (or in a suit I am short in).
    if (RESPONDER_REBIDS_SIX && agreed !== 'notrump' && lengthIn(hand, agreed) >= 6 && P.strain !== agreed && sb && sb.by === partnerSeat && myBids.length === 1 &&
        (P.strain === 'notrump' || lengthIn(hand, P.strain) <= 2)) {
      const c = cheapestBid(agreed);
      if (c && c.level <= 3 && c.level === cheapestLevel(sb, agreed)) return c;
    }
    return placed;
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
    const partnerJumped = P.strain === open.strain && P.level === open.level + 2 && partnerBids.length >= 2 &&
      jumpedAt(calls, calls.findIndex((c) => c.seat === partnerSeat && c.call === P));
    // Opener's jump in a new suit (19+) forces to game.
    const mine = myBids[0];
    const pIndex = calls.findIndex((c) => c.seat === partnerSeat && c.call === P);
    const jumpShift = !!mine && mine.level === 1 && partnerBids.length === 2 && P.strain !== open.strain && P.strain !== 'notrump' && jumpedAt(calls, pIndex);
    if (hcp < (jumpShift ? 0 : partnerJumped ? 8 : game(13))) return PASS;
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
    // Partner's double of their notrump is for penalty: it stands.
    if (partnerLast?.kind === 'double' && sb.strain === 'notrump') return PASS;
    if (partnerLast?.kind === 'double' && sb.by !== partnerSeat) {
      // Answer the negative double at the cheapest level, up to the three level:
      // an unbid four-card major, notrump with their suit stopped, a five-card
      // suit of my own, another four-card suit, else the opening suit again.
      const T = sb.strain as StandardSuit;
      const top = 3;
      for (const M of MAJORS) {
        if (M === T || M === O || lengthIn(hand, M) < 4) continue;
        const c = cheapest(M);
        if (c && c.level <= top) return c;
      }
      const own = cheapest(O);
      const nt = cheapest('notrump');
      if (nt && nt.level <= top && stopperIn(hand, T) && noShortSuit(hand)) return nt;
      if (own && own.level <= top && lengthIn(hand, O as StandardSuit) >= 5) return own;
      for (const x of STANDARD_SUITS) {
        if (x === T || x === O || lengthIn(hand, x) < 4) continue;
        const c = cheapest(x);
        if (c && c.level <= top) return c;
      }
      return own && own.level <= top ? own : PASS;
    }
    if (lengthIn(hand, O as StandardSuit) >= 6) {
      const own = cheapest(O);
      if (own && (own.level <= 2 || (own.level === 3 && hcp >= compete(16)))) return own;
    }
    // Their overcall is passed round to me: with shortness in it and support
    // for the other suits, double again for takeout. Partner may hold a
    // penalty pass (their suit, and no call over it), and otherwise picks a suit.
    const passedRound = calls.length >= 2 && calls.slice(-2).every((c) => c.call.kind === 'pass');
    if (REOPENING_DOUBLE && passedRound && sb.strain !== 'notrump' && sb.level <= 2 && hcp >= compete(13) && lengthIn(hand, sb.strain) <= 2 &&
        STANDARD_SUITS.filter((x) => x !== sb.strain && x !== O).every((x) => lengthIn(hand, x) >= 3) && legal({ kind: 'double' })) {
      return { kind: 'double' };
    }
    return PASS;
  }
  };
}

const styled = new Map<string, (ctx: BotContext) => Call>();
/**
 * The bidder for the style the table states for the seat to call
 * (`ctx.agreements.styles`, Standard when it states none), with or without
 * the simulation review. A bidder made for one persona (`makeBridgeBidder`,
 * the field's tables) ignores the table's styles.
 */
export function bidderAt(ctx: BotContext, options: BridgeBidderOptions = {}): (ctx: BotContext) => Call {
  const persona = personaAt(ctx.agreements, ctx.seat);
  const key = `${persona.id}:${options.simulate === true ? 'sim' : 'plain'}`;
  let b = styled.get(key);
  if (b === undefined) {
    b = makeBridgeBidder(persona, options);
    styled.set(key, b);
  }
  return b;
}

/** The default bidder: each seat in the style the table states for it (Standard when none). Existing call sites import this. */
export const bridgeBidder = (ctx: BotContext): Call => bidderAt(ctx)(ctx);
/** The same without the simulation review (the samplers' re-bid check). */
export const plainBridgeBidder = bridgeBidder;

/** Strain ordering, low → high (clubs 0 … notrump 4); shared with auction.ts. */
