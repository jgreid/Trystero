// What a Bridge call means: the explanations behind the auction ledger's
// hover/tap and the call picker (ROADMAP Bridge step 2, "describeCall").
//
// `describeCall(calls, index, agreements)` reads the auction up to `index` from
// the CALLER'S point of view and says what the call at `index` shows under the
// caller's system — the same sequences the bots bid (bridgeBidder.ts for
// Standard American, bridgeForcingClub.ts for the Forcing 1♣), so a human
// reading the ledger learns exactly what a bot partner or opponent holds.
// Only public information is used: the calls and the agreements, never a hand.
//
// An `alert` marks an artificial call — one whose meaning is not "I like this
// strain" (Stayman, transfers, the strong 2♣ and its 2♦ reply, Blackwood and
// its answers, the forcing 1♣ and its negative 1♦). Natural calls are not
// alerted, as at a real table.
//
// `hcp` and `minLength` are the machine-checkable part of the meaning:
// tests/bridgeExplain.test.ts bids thousands of deals with the real bots and
// checks every bound against the hand that made the call, so an explanation
// that drifts from the bidder fails a test rather than misleading a player.
// A pass gets bounds only in an uncontested auction (after interference a bot
// passes whenever its intended call was overtaken, whatever it holds).

import type { Call, Partnerships, SeatedCall, StandardSuit, Strain } from '../core/types.js';
import { CROSS_TABLE } from '../core/types.js';
import { strainRank } from '../modules/auction.js';
import { type BiddingAgreements, systemOf } from './bridgeSystems.js';
import { describeForcingClub } from './bridgeExplainForcingClub.js';
import {
  type AuctionView,
  type BidCall,
  type CallMeaning,
  auctionView,
  bidText,
  isBid,
  m,
  MAX_HCP,
  same,
} from './bridgeAuctionView.js';

export type { CallMeaning } from './bridgeAuctionView.js';

const GLYPH: Record<Strain, string> = { clubs: '♣', diamonds: '♦', hearts: '♥', spades: '♠', notrump: 'NT' };
const isMajor = (s: Strain): s is 'hearts' | 'spades' => s === 'hearts' || s === 'spades';

/**
 * The meaning of `calls[index]` under the caller's side's system. `calls` may
 * run past `index` (the ledger passes the whole auction); only the calls before
 * it are read. To explain a call not yet made, pass the auction so far with the
 * candidate appended.
 */
export function describeCall(
  calls: readonly SeatedCall[],
  index: number,
  agreements?: BiddingAgreements,
  partnerships: Partnerships = CROSS_TABLE,
): CallMeaning {
  const sc = calls[index];
  if (!sc) return m('');
  const v = auctionView(calls.slice(0, index), sc.seat, partnerships);
  const system = systemOf(agreements, v.side);
  if (system === 'forcingClub') {
    const fc = describeForcingClub(v, sc.call);
    if (fc) return fc;
  }
  return describeStandard(v, sc.call, system === 'forcingClub');
}

/** Standard American, as bridgeBidder.ts bids it. `fcSide`: the 1NT opening differs slightly. */
function describeStandard(v: AuctionView, call: Call, fcSide: boolean): CallMeaning {
  return (
    slamLadder(v, call) ??
    notrumpConventions(v, call) ??
    (v.sb === null ? opening(call, fcSide) : null) ??
    (v.opening && v.weOpened ? constructive(v, call) : null) ??
    competitive(v, call) ??
    natural(v, call)
  );
}

// ── Blackwood, quantitative 4NT, the 5NT king-ask ──────────────────────────

function slamLadder(v: AuctionView, call: Call): CallMeaning | null {
  const { sb, partner, myBids, partnerBids, myLastBid } = v;
  if (sb && sb.by === partner && same(sb, 4, 'notrump')) {
    const iOpenedNT = myBids.some((b) => (b.level === 1 || b.level === 2) && b.strain === 'notrump');
    const iOpened1NT = myBids.some((b) => same(b, 1, 'notrump'));
    const transfer =
      iOpened1NT &&
      ((partnerBids.some((b) => same(b, 2, 'diamonds')) && myBids.some((b) => same(b, 2, 'hearts'))) ||
        (partnerBids.some((b) => same(b, 2, 'hearts')) && myBids.some((b) => same(b, 2, 'spades'))));
    if (iOpenedNT && !agreedTrump(v) && !transfer) {
      const twoNT = myBids.some((b) => same(b, 2, 'notrump'));
      if (same(isBid(call) ? call : null, 6, 'notrump'))
        return m(`Accepts the slam invitation: a maximum ${twoNT ? '2NT (21)' : '1NT (16–17)'}`, {
          hcp: twoNT ? [21, 21] : [16, 17],
        });
      if (call.kind === 'pass') return m('Declines the slam invitation: a minimum', { hcp: twoNT ? [20, 20] : [15, 15] });
    }
    if (isBid(call) && call.level === 5 && call.strain !== 'notrump') {
      const aces = { clubs: '0 or 4 aces', diamonds: '1 ace', hearts: '2 aces', spades: '3 aces' }[call.strain];
      return m(`Blackwood answer: ${aces}`, { alert: true });
    }
  }
  if (sb && sb.by === partner && same(sb, 5, 'notrump') && isBid(call) && call.level === 6 && call.strain !== 'notrump') {
    const kings = { clubs: '0 or 4 kings', diamonds: '1 king', hearts: '2 kings', spades: '3 kings' }[call.strain];
    return m(`King-ask answer: ${kings}`, { alert: true });
  }
  if (same(myLastBid, 4, 'notrump') && sb && sb.by === partner && sb.level === 5 && sb.strain !== 'notrump' && isBid(call)) {
    if (same(call, 5, 'notrump')) return m('Asks for kings: the partnership holds all four aces (grand slam try)', { alert: true });
    if (call.level === 5) return m('Signs off: two aces are missing');
    if (call.level === 6) return m('Small slam: one ace is missing');
  }
  if (same(myLastBid, 5, 'notrump') && sb && sb.by === partner && sb.level === 6 && sb.strain !== 'notrump' && isBid(call)) {
    if (call.level === 7) return m('Grand slam: all the aces and at least three kings');
    if (call.level === 6) return m('Small slam: a king too few for the grand');
  }
  return null;
}

/** The highest suit both partners have bid. */
function agreedTrump(v: AuctionView): StandardSuit | null {
  let found: StandardSuit | null = null;
  for (const s of ['clubs', 'diamonds', 'hearts', 'spades'] as const) {
    if (v.myBids.some((b) => b.strain === s) && v.partnerBids.some((b) => b.strain === s)) found = s;
  }
  return found;
}

// ── Stayman and Jacoby transfers, after the 1NT opening ─────────────────────

function notrumpConventions(v: AuctionView, call: Call): CallMeaning | null {
  const { sb, partner, myBids, partnerBids, myLastBid } = v;
  const iOpened1NT = myBids.some((b) => same(b, 1, 'notrump'));
  const partnerOpened1NT = partnerBids.some((b) => same(b, 1, 'notrump'));
  const b = isBid(call) ? call : null;

  if (iOpened1NT && sb && sb.by === partner && same(sb, 2, 'clubs')) {
    if (same(b, 2, 'hearts')) return m('Answers Stayman: 4+ hearts', { len: { hearts: 4 } });
    if (same(b, 2, 'spades')) return m('Answers Stayman: 4+ spades, not four hearts', { len: { spades: 4 } });
    if (same(b, 2, 'diamonds')) return m('Answers Stayman: no 4-card major', { alert: true });
  }
  if (iOpened1NT && sb && sb.by === partner && sb.level === 2 && (sb.strain === 'diamonds' || sb.strain === 'hearts')) {
    const target = sb.strain === 'diamonds' ? 'hearts' : 'spades';
    if (same(b, 2, target)) return m(`Completes the transfer: partner has 5+ ${target}`);
  }
  // The 1NT opener answers an invitation (2NT, or 3 of a major it showed or was transferred to).
  if (v.openerSeat === v.seat && same(v.opening, 1, 'notrump') && sb && sb.by === partner) {
    const M: StandardSuit | null =
      partnerBids.some((x) => same(x, 2, 'diamonds')) && myBids.some((x) => same(x, 2, 'hearts'))
        ? 'hearts'
        : partnerBids.some((x) => same(x, 2, 'hearts')) && myBids.some((x) => same(x, 2, 'spades'))
          ? 'spades'
          : null;
    if (same(sb, 2, 'notrump')) {
      if (M && same(b, 4, M)) return m(`Accepts: 3+ ${M} and a maximum (16–17)`, { hcp: [16, 17], len: { [M]: 3 } });
      if (M && same(b, 3, M)) return m(`Declines in ${M}: 3+ ${M}, a minimum (15)`, { hcp: [15, 15], len: { [M]: 3 } });
      if (same(b, 3, 'notrump')) return m('Accepts the invitation: a maximum (16–17)', { hcp: [16, 17] });
      if (call.kind === 'pass') return m('Declines the invitation: a minimum (15)', v.uncontested ? { hcp: [15, 15] } : {});
    }
    if (sb.level === 3 && isMajor(sb.strain) && myBids.some((x) => x.strain === sb.strain)) {
      if (same(b, 4, sb.strain)) return m('Accepts the invitation: 16–17, or a shapely 15', { hcp: [15, 17] });
      if (call.kind === 'pass') return m('Declines the invitation: a minimum', v.uncontested ? { hcp: [15, 16] } : {});
    }
    if (same(sb, 3, 'notrump') && M && same(b, 4, M)) return m(`Prefers the major: 3+ ${M}`, { len: { [M]: 3 } });
  }
  if (same(myLastBid, 2, 'clubs') && partnerOpened1NT && sb && sb.by === partner && sb.level === 2 && sb.strain !== 'clubs' && sb.strain !== 'notrump') {
    const major = isMajor(sb.strain) ? sb.strain : null;
    if (b && major && b.strain === major && b.level === 4) return m(`Game: a 4-4 ${major} fit and 10+ HCP`, { hcp: [10, MAX_HCP], len: { [major]: 4 } });
    if (b && major && b.strain === major && b.level === 3) return m(`Invites game: a 4-4 ${major} fit and 8–9 HCP`, { hcp: [8, 9], len: { [major]: 4 } });
    if (same(b, 6, 'notrump')) return m('Small slam: no major fit, 18+ HCP', { hcp: [18, MAX_HCP] });
    if (same(b, 4, 'notrump')) return m('Quantitative: no major fit, invites 6NT with 16–17 HCP', { hcp: [16, 17] });
    if (same(b, 3, 'notrump')) return m('Game in notrump: no major fit, 10–15 HCP', { hcp: [10, 15] });
    if (same(b, 2, 'notrump')) return m('Invites 3NT: no major fit, 8–9 HCP', { hcp: [8, 9] });
    if (call.kind === 'pass' && v.uncontested) return m('Passes: a weak Stayman', { hcp: [0, 7] });
  }
  const transferBid = myLastBid && myLastBid.level === 2 && (myLastBid.strain === 'diamonds' || myLastBid.strain === 'hearts');
  if (transferBid && partnerOpened1NT && sb && sb.by === partner && sb.level === 2) {
    const M: StandardSuit = myLastBid.strain === 'diamonds' ? 'hearts' : 'spades';
    if (sb.strain === M) {
      if (same(b, 4, 'notrump')) return m(`Blackwood: asks for aces, ${M} agreed (16+ HCP)`, { alert: true, hcp: [16, MAX_HCP] });
      if (same(b, 4, M)) return m(`Game: 6+ ${M}, 10–15 HCP`, { hcp: [10, 15], len: { [M]: 6 } });
      if (same(b, 3, 'notrump')) return m(`Choice of games: exactly five ${M}, 10–15 HCP`, { hcp: [10, 15], len: { [M]: 5 } });
      if (same(b, 3, M)) return m(`Invites game: 6+ ${M}, 8–9 HCP`, { hcp: [8, 9], len: { [M]: 6 } });
      if (same(b, 2, 'notrump')) return m(`Invites game: five ${M}, 8–9 HCP`, { hcp: [8, 9], len: { [M]: 5 } });
      if (call.kind === 'pass' && v.uncontested) return m(`Plays in 2${GLYPH[M]}: a weak hand`, { hcp: [0, 7] });
    }
  }
  return null;
}

// ── Openings ───────────────────────────────────────────────────────────────

function opening(call: Call, fcSide: boolean): CallMeaning | null {
  if (call.kind === 'pass')
    return m(fcSide ? 'No opening: under 12 HCP (10–11 open only with Rule-of-20 shape), and no weak two or preempt' : 'No opening: under 12 HCP (10–11 open only with Rule-of-20 shape), and no weak two or preempt', { hcp: [0, 11] });
  if (!isBid(call)) return null;
  const { level, strain } = call;
  if (same(call, 1, 'notrump'))
    return m(
      fcSide
        ? 'Balanced 15–17 (with 15–16 and two unstopped suits, 1♣ instead)'
        : 'Balanced 15–17',
      { hcp: [15, 17] },
    );
  if (same(call, 2, 'notrump')) return m('Balanced 20–21', { hcp: [20, 21] });
  if (same(call, 2, 'clubs')) return m('Strong and artificial: 22+ HCP, any shape, forcing to game', { alert: true, hcp: [22, MAX_HCP] });
  if (level === 1 && strain !== 'notrump')
    return m(
      isMajor(strain)
        ? `12–21 HCP (or 10–11 by the Rule of 20), 5+ ${strain}, the longest suit`
        : `12–21 HCP (or 10–11 by the Rule of 20), 3+ ${strain}: the longest suit, or the longer minor without a 5-card major`,
      { hcp: [10, 21], len: { [strain]: isMajor(strain) ? 5 : 3 } },
    );
  if (level === 2 && strain !== 'notrump')
    return m(`Weak two: 6 ${strain}, 5–10 HCP`, { hcp: [5, 10], len: { [strain]: 6 } });
  if (level === 3 && strain !== 'notrump')
    return m(`Preempt: 7+ ${strain}, 5–10 HCP`, { hcp: [5, 10], len: { [strain]: 7 } });
  return null;
}

// ── Our side opened ────────────────────────────────────────────────────────

function constructive(v: AuctionView, call: Call): CallMeaning | null {
  const open = v.opening!;
  const partnerOpened = v.openerSeat === v.partner;
  const iAmOpener = v.openerSeat === v.seat;
  const meaning = same(open, 2, 'clubs')
    ? strongTwoClubs(v, call, partnerOpened, iAmOpener)
    : partnerOpened && !v.iHaveBid
      ? response(v, call, open)
      : iAmOpener && v.partnerBids.length > 0
        ? openerRebid(v, call, open, 11)
        : partnerOpened && v.iHaveBid
          ? responderRebid(v, call, open)
          : null;
  if (meaning) return meaning;
  if (call.kind !== 'pass') return null;
  return m(v.uncontested ? 'Nothing more to say' : 'Passes: nothing to add over the opponents\' bid');
}

function strongTwoClubs(v: AuctionView, call: Call, partnerOpened: boolean, iAmOpener: boolean): CallMeaning | null {
  const b = isBid(call) ? call : null;
  if (partnerOpened && !v.iHaveBid && same(b, 2, 'diamonds'))
    return m('Waiting: artificial, says nothing about diamonds; game is forced', { alert: true });
  const P = v.partnerBids.at(-1) ?? null;
  if (iAmOpener && same(P, 2, 'diamonds') && v.myBids.length === 1 && b) {
    if (same(b, 2, 'notrump')) return m('Balanced 22–24', { hcp: [22, 24] });
    if (same(b, 3, 'notrump')) return m('Balanced 25+', { hcp: [25, MAX_HCP] });
    if (b.strain !== 'notrump') return m(`Natural: ${b.strain} is the longest suit; game is forced`, { hcp: [22, MAX_HCP], len: { [b.strain]: 4 } });
  }
  if (partnerOpened && v.iHaveBid && P && b) {
    if (same(P, 2, 'notrump')) {
      if (same(b, 6, 'notrump')) return m('Small slam opposite 22–24: 11+ HCP', { hcp: [11, MAX_HCP] });
      if (same(b, 3, 'notrump')) return m('Game opposite 22–24: under 11 HCP', { hcp: [0, 10] });
    }
    if (P.strain !== 'notrump' && b.strain === P.strain) return m(`Game: 3+ card ${P.strain} support`, { len: { [P.strain]: 3 } });
    if (same(b, 3, 'notrump')) return m(`Game in notrump: fewer than three ${P.strain === 'notrump' ? 'cards' : P.strain}`);
  }
  return null;
}

/** Responder's first call opposite partner's opening. */
function response(v: AuctionView, call: Call, open: BidCall): CallMeaning | null {
  const O = open.strain;
  const b = isBid(call) ? call : null;
  const pass = call.kind === 'pass' && v.uncontested;

  if (same(open, 1, 'notrump')) {
    if (same(b, 2, 'hearts')) return m('Transfer: shows 5+ spades and asks partner to bid 2♠', { alert: true, len: { spades: 5 } });
    if (same(b, 2, 'diamonds')) return m('Transfer: shows 5+ hearts and asks partner to bid 2♥', { alert: true, len: { hearts: 5 } });
    if (same(b, 2, 'clubs')) return m('Stayman: asks for a 4-card major; shows a 4-card major and 8+ HCP', { alert: true, hcp: [8, MAX_HCP] });
    if (same(b, 6, 'notrump')) return m('Small slam: 18+ HCP, no 4-card major', { hcp: [18, MAX_HCP] });
    if (same(b, 4, 'notrump')) return m('Quantitative: invites 6NT with 16–17 HCP', { hcp: [16, 17] });
    if (same(b, 3, 'notrump')) return m('To play: 10–15 HCP, no 4-card major', { hcp: [10, 15] });
    if (same(b, 2, 'notrump')) return m('Invites 3NT: 8–9 HCP, no 4-card major', { hcp: [8, 9] });
    if (pass) return m('Passes 1NT: under 8 HCP, no 5-card major', { hcp: [0, 7] });
    return null;
  }
  if (same(open, 2, 'notrump')) {
    if (same(b, 6, 'notrump')) return m('Small slam: 13+ HCP', { hcp: [13, MAX_HCP] });
    if (same(b, 4, 'notrump')) return m('Quantitative: invites 6NT with 11–12 HCP', { hcp: [11, 12] });
    if (same(b, 3, 'notrump')) return m('To play: 5–10 HCP', { hcp: [5, 10] });
    if (pass) return m('Passes 2NT: under 5 HCP', { hcp: [0, 4] });
    return null;
  }
  if (open.level === 2 && O !== 'clubs') {
    if (b && b.level === 4 && b.strain === O) return m(`Game: 3+ ${O} and 15+ HCP`, { hcp: [15, MAX_HCP], len: { [O]: 3 } });
    if (same(b, 3, 'notrump')) return m('To play: balanced 16+', { hcp: [16, MAX_HCP] });
    if (pass) return m('Passes the weak two');
    return null;
  }
  if (open.level === 3 && O !== 'notrump') {
    if (b && b.level === 4 && b.strain === O) return m(`Game: 2+ ${O} and 15+ HCP`, { hcp: [15, MAX_HCP] });
    if (same(b, 3, 'notrump')) return m('To play: 16+, no short suit', { hcp: [16, MAX_HCP] });
    if (pass) return m('Passes the preempt');
    return null;
  }
  if (open.level !== 1 || O === 'notrump') return null;

  // A one-level suit opening.
  if (b && b.strain === O) {
    if (b.level === 2) return m(`Single raise: 3+ ${O} (4+ in a minor), 6–9 HCP (or weaker with 5-card support)`, { hcp: [0, 9], len: { [O]: isMajor(O) ? 3 : 4 } });
    if (b.level === 3) return m(`Limit raise: invites game, 10–12 points with ${isMajor(O) ? '3' : '4'}+ ${O}`, { hcp: [3, 12], len: { [O]: isMajor(O) ? 3 : 4 } });
    if (b.level === 4 && isMajor(O)) return m(`Game raise: 13+ points with 3+ ${O}`, { len: { [O]: 3 } });
    if (b.level === 5) return m(`Game in ${O}: 13+ points, 4+ support, unbalanced`, { len: { [O]: 4 } });
  }
  if (same(b, 4, 'notrump')) return m('Blackwood: asks for aces; a fit and slam values', { alert: true });
  if (b && b.level === 1 && b.strain !== 'notrump' && strainRank(b.strain) > strainRank(O))
    return m(`New suit: 4+ ${b.strain}, 6+ HCP, forcing`, { hcp: [6, MAX_HCP], len: { [b.strain]: 4 } });
  if (same(b, 1, 'notrump')) return m('6–10 HCP, no fit and nothing to show at the one level', { hcp: [6, 10] });
  if (same(b, 2, 'notrump')) return m('Invites 3NT: 11–12 HCP, no fit', { hcp: [11, 12] });
  if (same(b, 3, 'notrump')) return m('To play: 13+ points, no major fit', { hcp: [10, MAX_HCP] });
  if (b && b.level === 2 && b.strain !== 'notrump' && strainRank(b.strain) < strainRank(O))
    return m(`New suit at the two level: 5+ ${b.strain}, 11–12 HCP`, { hcp: [11, 12], len: { [b.strain]: 5 } });
  if (pass) return m('Passes: under 6 HCP', { hcp: [0, 5] });
  return null;
}

function openerRebid(v: AuctionView, call: Call, open: BidCall, openMin: number): CallMeaning | null {
  const O = open.strain;
  const P = v.partnerBids.at(-1)!;
  const b = isBid(call) ? call : null;
  const pass = call.kind === 'pass';
  if (P.strain === O && O !== 'notrump' && P.level > open.level) {
    if (P.level === 2) {
      if (b && b.level === 3 && b.strain === O) return m('Invites game: 16–17 points');
      if (b && (b.level === 4 || b.level === 5 || same(b, 3, 'notrump'))) return m('Game: 18+ points opposite a single raise');
      if (pass) return m('Minimum: no game opposite a single raise');
    }
    if (P.level === 3) {
      if (same(b, 4, 'notrump')) return m('Blackwood: asks for aces; slam values opposite a limit raise', { alert: true });
      if (b) return m('Accepts the invitation: game');
      if (pass) return m('Declines the invitation: a minimum');
    }
    return pass ? m('Game is reached') : null;
  }
  if (same(P, 1, 'notrump')) {
    if (same(b, 2, 'notrump')) return m('Invites 3NT: 16–17 HCP', { hcp: [16, 17] });
    if (b && (same(b, 3, 'notrump') || b.level === 4)) return m('Game: 18+ HCP', { hcp: [18, MAX_HCP] });
    if (pass) return m('Minimum: no game opposite 6–10');
  }
  if (same(P, 2, 'notrump')) {
    if (same(b, 3, 'notrump')) return m('Accepts the invitation: 14+ HCP', { hcp: [14, MAX_HCP] });
    if (pass) return m('Declines the invitation: a minimum', { hcp: [0, 13] });
  }
  if (P.level >= 3) return pass ? m('Partner has placed the game') : null;
  const R = P.strain;
  if (R !== 'notrump' && R !== O && b) {
    if (b.strain === R) {
      if (b.level === 4) return m(`Raises to game: 4+ ${R}, 19+ HCP`, { hcp: [19, MAX_HCP], len: { [R]: 4 } });
      if (b.level === P.level + 1) return m(`Simple raise: 4+ ${R}, a minimum`, { len: { [R]: 4 } });
      if (b.level === 3) return m(`Jump raise: 4+ ${R}, 16–18 HCP, invites game`, { hcp: [16, 18], len: { [R]: 4 } });
    }
    if (same(b, 1, 'notrump')) return m(`Balanced minimum (${openMin}–17), no fit`, { hcp: [openMin, 17] });
    if (same(b, 2, 'notrump')) return m('Balanced, no fit: 18+ HCP (or 1NT was not available)');
    if (b.strain === O) return b.level > open.level + 1 ? m(`Jump rebid: 6+ ${O}, 16+ HCP`, { len: { [O]: 6 } }) : m(`Rebids ${O}: a minimum`);
    return m(`Natural: 6+ ${b.strain}`);
  }
  return null;
}

function responderRebid(v: AuctionView, call: Call, open: BidCall): CallMeaning | null {
  const O = open.strain;
  const P = v.partnerBids.at(-1)!;
  const b = isBid(call) ? call : null;
  const pass = call.kind === 'pass';
  if (P.strain === O && O !== 'notrump' && P.level === 3) {
    if (b) return m('Accepts the invitation: game');
    if (pass) return m('Declines the invitation');
  }
  const agreed = v.myBids[0]!.strain;
  if (P.strain === agreed && agreed !== 'notrump' && P.level > v.myBids[0]!.level && P.level < (isMajor(agreed) ? 4 : 5)) {
    if (P.level === 3) {
      if (b) return m('Accepts the invitation: game');
      if (pass) return m('Declines the invitation');
    }
    if (b && b.level === 3 && b.strain === agreed) return m('Invites game: 10–11 points');
    if (b) return m('Game: 12+ points');
    if (pass) return m('No game');
  }
  if (same(P, 2, 'notrump')) {
    if (same(b, 3, 'notrump')) return m('Accepts the invitation: 8+ HCP', { hcp: [8, MAX_HCP] });
    if (pass) return m('Declines the invitation', v.uncontested ? { hcp: [0, 7] } : {});
  }
  if (same(P, 1, 'notrump')) {
    if (same(b, 3, 'notrump')) return m('Game: 13+ HCP', { hcp: [13, MAX_HCP] });
    if (same(b, 2, 'notrump')) return m('Invites 3NT: 11–12 HCP', { hcp: [11, 12] });
    if (pass) return m('Passes 1NT: no game', v.uncontested ? { hcp: [0, 10] } : {});
  }
  if (b && P.strain !== 'notrump' && b.strain === P.strain) return m(`Raises ${P.strain}: a fit`);
  if (same(b, 3, 'notrump')) return m('Game in notrump: 13+ HCP', { hcp: [13, MAX_HCP] });
  if (b && (b.level === 4 || b.level === 5)) return m('Game');
  if (b && b.level === 3 && b.strain !== 'notrump') return m('Invites game');
  return pass ? m('No further interest') : null;
}

// ── The opponents opened ───────────────────────────────────────────────────

function competitive(v: AuctionView, call: Call): CallMeaning | null {
  const { sb, partner, prior } = v;
  if (!sb) return null;
  const b = isBid(call) ? call : null;
  const partnerLast = [...prior].reverse().find((c) => c.seat === partner)?.call ?? null;
  const sbOurs = sb.by === v.seat || sb.by === partner;
  if (partnerLast?.kind === 'double' && !v.iHaveActed && !sbOurs) {
    const threeWasLegal = (st: Strain): boolean => sb.level < 3 || (sb.level === 3 && strainRank(st) > strainRank(sb.strain));
    if (b && b.level === 4 && isMajor(b.strain) && threeWasLegal(b.strain)) return m(`Game opposite partner's takeout double: 4+ ${b.strain}, 13+ HCP`, { hcp: [13, MAX_HCP], len: { [b.strain]: 4 } });
    if (same(b, 3, 'notrump') && sb.level < 3) return m(`Game opposite partner's takeout double: 13+ HCP, ${sb.strain} stopped`, { hcp: [13, MAX_HCP] });
    if (b) return m("Answers partner's takeout double: the longest unbid suit (a jump shows 11+)");
  }
  if (v.iHaveActed && b && b.level === 4 && isMajor(b.strain) && same(sb, sb.level, b.strain) && sb.by === partner)
    return m(`Game: a good hand (16+ or six losers) opposite partner's ${b.strain}`);
  if (v.iHaveActed) return call.kind === 'pass' ? m('Has already described the hand') : null;
  if (sbOurs) {
    if (b && sb.strain !== 'notrump' && b.strain === sb.strain) {
      if (b.level === 4 && isMajor(sb.strain)) return m(`Raises partner to game: 3+ ${sb.strain}, 13+ points`, { len: { [sb.strain]: 3 } });
      return m(`Raises partner: 3+ ${sb.strain}, 6+ HCP`, { hcp: [6, MAX_HCP], len: { [sb.strain]: 3 } });
    }
    if (same(b, 2, 'clubs') && same(sb, 1, 'notrump')) return m('Stayman: asks for a 4-card major (8+ HCP)', { alert: true, hcp: [8, MAX_HCP] });
    return call.kind === 'pass' ? m("No raise of partner's suit") : null;
  }
  if (call.kind === 'pass') return m('No overcall or takeout double');
  if (call.kind === 'double' && sb.level === 1 && sb.strain !== 'notrump')
    return m(`Takeout: 13+ HCP, short in ${sb.strain}, 3+ cards in every other suit`, {
      hcp: [13, MAX_HCP],
      len: Object.fromEntries((['clubs', 'diamonds', 'hearts', 'spades'] as const).filter((s) => s !== sb.strain).map((s) => [s, 3])),
    });
  if (b && b.strain !== 'notrump') {
    if (b.level <= 2) return m(`Overcall: ${b.strain} is the longest suit, 12+ HCP`, { hcp: [12, MAX_HCP] });
    if (b.level === 3) return m(`Overcall at the three level: 6+ ${b.strain}, 13+ HCP`, { hcp: [13, MAX_HCP], len: { [b.strain]: 6 } });
  }
  return null;
}

// ── Anything off the bots' map ─────────────────────────────────────────────

function natural(v: AuctionView, call: Call): CallMeaning {
  switch (call.kind) {
    case 'pass':
      return m('Nothing to show');
    case 'double': {
      const partnerBid = v.partnerBids.length > 0;
      return m(partnerBid || v.iHaveActed ? 'Penalty double: expects to defeat the contract' : 'Takeout double');
    }
    case 'redouble':
      return m('Redouble: confident the contract makes');
    case 'bid':
      return call.strain === 'notrump' ? m(`Natural: ${bidText(call)}`) : m(`Natural: ${call.strain}`);
  }
}

