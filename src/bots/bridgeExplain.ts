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
// strain" (Stayman, transfers, the strong 2♣ and its negative 2♦, Blackwood and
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
import { type BridgePersona, personaAt } from './bridgePersona.js';
import { describeForcingClub } from './bridgeExplainForcingClub.js';
import {
  type AuctionView,
  type BidCall,
  type CallMeaning,
  auctionView,
  bidText,
  cheapestLevel,
  contestedBeforeFirstBid,
  firstBidOverInterference,
  jumpedAt,
  isBid,
  m,
  MAX_HCP,
  same,
} from './bridgeAuctionView.js';

export type { CallMeaning } from './bridgeAuctionView.js';

const GLYPH: Record<Strain, string> = { clubs: '♣', diamonds: '♦', hearts: '♥', spades: '♠', notrump: 'NT' };
const isMajor = (s: Strain): s is 'hearts' | 'spades' => s === 'hearts' || s === 'spades';

/**
 * The auction as the caller sees it, with the caller's style: the persona's
 * dials move the same thresholds here that they move in the bidder
 * (bridgeBidder.ts `game()`, `slam()`, `compete()`, the opening minimum and the
 * preempt dial), so a call is explained with the ranges its caller bids on.
 */
type StyledView = AuctionView & { readonly style: BridgePersona };
/** "8–9", or "8" when the range is one count wide. */
const span = (lo: number, hi: number): string => (hi <= lo ? `${lo}` : `${lo}–${hi}`);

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
  const v: StyledView = { ...auctionView(calls.slice(0, index), sc.seat, partnerships), style: personaAt(agreements, sc.seat) };
  const system = systemOf(agreements, v.side);
  if (system === 'forcingClub') {
    const fc = describeForcingClub(v, sc.call, v.style.openingHcpMin);
    if (fc) return fc;
  }
  return describeStandard(v, sc.call, system === 'forcingClub', agreements);
}

/** Standard American, as bridgeBidder.ts bids it. `fcSide`: the 1NT opening differs slightly. */
function describeStandard(v: StyledView, call: Call, fcSide: boolean, agreements?: BiddingAgreements): CallMeaning {
  return (
    slamLadder(v, call, agreements) ??
    notrumpConventions(v, call) ??
    (v.sb === null ? opening(call, fcSide, v.style) : null) ??
    (v.opening && v.weOpened
      ? slamCheck(v, call, agreements) ?? constructive(v, call, fcSide) ?? natural(v, call)
      : competitive(v, call) ?? natural(v, call))
  );
}

// ── Blackwood, quantitative 4NT, the 5NT king-ask ──────────────────────────

function slamLadder(v: StyledView, call: Call, agreements?: BiddingAgreements): CallMeaning | null {
  const { sb, partner, myLastBid, prior } = v;
  const b = isBid(call) ? call : null;
  // The calls before a seat's most recent 4NT / 5NT.
  const before = (seat: number, level: number): readonly SeatedCall[] => {
    for (let i = prior.length - 1; i >= 0; i--) {
      const c = prior[i]!;
      if (c.seat === seat && isBid(c.call) && same(c.call, level, 'notrump')) return prior.slice(0, i);
    }
    return prior;
  };
  // Answering partner's 4NT.
  if (sb && sb.by === partner && same(sb, 4, 'notrump')) {
    const trump = blackwoodTrump(before(partner, 4), partner, agreements);
    if (trump === null) {
      const my = shownBy(prior, v.seat, agreements);
      const t = quantitativeAccept(my.hcp);
      if (same(b, 6, 'notrump') || same(b, 7, 'notrump'))
        return m(`Accepts the slam invitation: the top of the range shown`, { hcp: [t, my.hcp[1]] });
      if (call.kind === 'pass') return m('Declines the slam invitation: the bottom of the range shown', { hcp: [my.hcp[0], t - 1] });
    } else if (b && b.level === 5 && b.strain !== 'notrump') {
      const what = { clubs: '0 or 4 aces', diamonds: '1 ace', hearts: '2 aces', spades: '3 aces' }[b.strain];
      return m(`Blackwood answer: ${what}`, { alert: true });
    }
  }
  // Answering partner's 5NT king-ask.
  if (sb && sb.by === partner && same(sb, 5, 'notrump') && b && b.level === 6 && b.strain !== 'notrump') {
    const kings = { clubs: '0 or 4 kings', diamonds: '1 king', hearts: '2 kings', spades: '3 kings' }[b.strain];
    return m(`King-ask answer: ${kings}`, { alert: true });
  }
  // The asker places the contract after the Blackwood answer.
  if (same(myLastBid, 4, 'notrump') && sb && sb.by === partner && sb.level === 5 && sb.strain !== 'notrump' && b) {
    if (same(b, 5, 'notrump')) return m('Asks for kings: all four aces are held (grand slam try)', { alert: true, forcing: 'round' });
    if (b.level === 5) return m('Signs off: two aces are missing');
    if (b.level === 6) return m('Small slam: at most one ace is missing');
    if (b.level === 7) return m('Grand slam: all four aces and a long trump fit');
  }
  if (same(myLastBid, 5, 'notrump') && sb && sb.by === partner && sb.level === 6 && sb.strain !== 'notrump' && b) {
    if (b.level === 7) return m('Grand slam: all four aces and enough kings');
    if (b.level === 6) return m('Small slam: a king or two short of the grand');
  }
  return null;
}

/** The lowest HCP that accepts a quantitative 4NT, given the range one's own calls have shown. */
export function quantitativeAccept(range: readonly [number, number]): number {
  const [lo, hi] = range;
  return hi >= 30 ? lo + 3 : Math.ceil((lo + hi) / 2);
}


// ── Stayman and Jacoby transfers, after the 1NT opening ─────────────────────

function notrumpConventions(v: StyledView, call: Call): CallMeaning | null {
  const { sb, partner, myBids, partnerBids, myLastBid } = v;
  // A 1NT that started our side's bidding (an opening or a 1NT overcall), not a 1NT response or rebid.
  const iOpened1NT = same(v.opening, 1, 'notrump') && v.openerSeat === v.seat;
  const partnerOpened1NT = same(v.opening, 1, 'notrump') && v.openerSeat === partner;
  const b = isBid(call) ? call : null;
  const sl = v.style.slamShade;

  // Partner bid naturally over an overcall of my 1NT: Stayman and transfers are off.
  if (iOpened1NT && partnerBids.length >= 1 && contestedBeforeFirstBid(v.prior, partner)) {
    if (!sb || sb.by !== partner) return null;
    if (sb.level === 3 && isMajor(sb.strain)) {
      if (same(b, 4, sb.strain)) return m(`Raises: 3+ ${sb.strain}`, { len: { [sb.strain]: 3 } });
      if (same(b, 3, 'notrump')) return m(`No fit: fewer than three ${sb.strain}`, { max: { [sb.strain]: 2 } });
    }
    if (same(sb, 2, 'notrump')) {
      if (same(b, 3, 'notrump')) return m('Accepts the invitation: a maximum (16–17)', { hcp: [16, 18] });
      if (call.kind === 'pass') return m('Declines the invitation: a minimum (15)');
    }
    return call.kind === 'pass' ? m("Passes: partner's bid over the overcall was to play") : null;
  }

  if (iOpened1NT && partnerBids.length === 1 && sb && sb.by === partner && same(sb, 2, 'clubs')) {
    if (same(b, 2, 'hearts')) return m('Answers Stayman: 4+ hearts', { len: { hearts: 4 } });
    if (same(b, 2, 'spades')) return m('Answers Stayman: 4+ spades, not four hearts', { len: { spades: 4 } });
    if (same(b, 2, 'diamonds')) return m('Answers Stayman: no 4-card major', { alert: true });
  }
  if (iOpened1NT && partnerBids.length === 1 && sb && sb.by === partner && sb.level === 2 && (sb.strain === 'diamonds' || sb.strain === 'hearts')) {
    const target = sb.strain === 'diamonds' ? 'hearts' : 'spades';
    if (same(b, 2, target)) return m(`Completes the transfer: partner has 5+ ${target}`, { len: { [target]: 2 } });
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
      if (M && same(b, 4, M)) return v.weOpened ? m(`Accepts: 3+ ${M} and a maximum (16–17)`, { hcp: [16, 17], len: { [M]: 3 } }) : m(`Accepts: 3+ ${M} and a maximum`, { len: { [M]: 3 } });
      if (M && same(b, 3, M)) return v.weOpened ? m(`Declines in ${M}: 3+ ${M}, a minimum (15)`, { hcp: [15, 15], len: { [M]: 3 } }) : m(`Declines in ${M}: 3+ ${M}, a minimum`, { len: { [M]: 3 } });
      if (same(b, 3, 'notrump')) return m('Accepts the invitation: a maximum (16–17)', { hcp: [16, v.weOpened ? 17 : 18] });
      if (call.kind === 'pass') return m('Declines the invitation: a minimum (15)', v.uncontested && v.weOpened ? { hcp: [15, 15] } : {});
    }
    if (sb.level === 3 && isMajor(sb.strain) && myBids.some((x) => x.strain === sb.strain)) {
      if (same(b, 4, sb.strain)) return m('Accepts the invitation: 16–17, or a shapely 15', { hcp: [15, v.weOpened ? 17 : 18] });
      if (call.kind === 'pass') return m('Declines the invitation: a minimum', v.uncontested ? { hcp: [15, 16] } : {});
    }
    if (same(sb, 3, 'notrump') && M && same(b, 4, M)) return m(`Prefers the major: 3+ ${M}`, { len: { [M]: 3 } });
  }
  // My own first bid came after their overcall: natural, so no Stayman or transfer follows.
  const systemOn = myBids.length === 1 && !contestedBeforeFirstBid(v.prior, v.seat);
  if (systemOn && same(myLastBid, 2, 'clubs') && partnerOpened1NT && sb && sb.by === partner && sb.level === 2 && sb.strain !== 'clubs' && sb.strain !== 'notrump') {
    const major = isMajor(sb.strain) ? sb.strain : null;
    if (b && major && b.strain === major && b.level === 4) return m(`Game: a 4-4 ${major} fit and 10+ HCP`, { hcp: [10, MAX_HCP], len: { [major]: 4 } });
    if (b && major && b.strain === major && b.level === 3) return m(`Invites game: a 4-4 ${major} fit and 8–9 HCP`, { hcp: [8, 9], len: { [major]: 4 } });
    if (same(b, 6, 'notrump')) return m(`Small slam: no major fit, ${18 - sl}+ HCP`, { hcp: [18 - sl, MAX_HCP] });
    if (same(b, 4, 'notrump')) return m(`Quantitative: no major fit, invites 6NT with ${16 - sl}–${17 - sl} HCP`, { hcp: [16 - sl, 17 - sl] });
    if (same(b, 3, 'notrump')) return m(`Game in notrump: no major fit, 10–${15 - sl} HCP`, { hcp: [10, 15 - sl] });
    if (same(b, 2, 'notrump')) return m('Invites 3NT: no major fit, 8–9 HCP', { hcp: [8, 9] });
    if (call.kind === 'pass' && v.uncontested) return m('Passes: a weak Stayman', { hcp: [0, 7] });
  }
  const transferBid = myLastBid && myLastBid.level === 2 && (myLastBid.strain === 'diamonds' || myLastBid.strain === 'hearts');
  if (systemOn && transferBid && partnerOpened1NT && sb && sb.by === partner && sb.level === 2) {
    const M: StandardSuit = myLastBid.strain === 'diamonds' ? 'hearts' : 'spades';
    if (sb.strain === M) {
      if (same(b, 4, 'notrump')) return m(`Blackwood: asks for aces, ${M} agreed (16+ HCP)`, { alert: true, hcp: [16, MAX_HCP], forcing: 'round' });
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

function opening(call: Call, fcSide: boolean, style: BridgePersona): CallMeaning | null {
  // The one-level opening: `open`+ HCP, or two fewer with the shape (the Rule
  // of 20; a lighter opener moves the rule with it). Preempts: the dial widens
  // the range (and takes a six-card major at the three level) or asks for honours.
  const open = style.openingHcpMin - 1;
  const rule = `${open - 2}–${open - 1}`;
  const ruleOf = 20 + (style.openingHcpMin - 13);
  const pre = style.preemptShade;
  const weak: readonly [number, number] = [5 - Math.max(0, pre), 10 + Math.max(0, pre)];
  const honours = pre < 0 ? ', two of the top three honours' : '';
  if (call.kind === 'pass')
    return m(`No opening: under ${open} HCP (${rule} open only with Rule-of-${ruleOf} shape), and no weak two or preempt`, { hcp: [0, open - 1] });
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
  if (same(call, 2, 'clubs')) return m('Strong and artificial: 22+ HCP, any shape, forcing to game. Partner answers 2♦ with 0–7', { alert: true, hcp: [22, MAX_HCP], forcing: 'game' });
  if (level === 1 && strain !== 'notrump')
    return m(
      isMajor(strain)
        ? `${open}–21 HCP (or ${rule} by the Rule of ${ruleOf}), 5+ ${strain}, the longest suit`
        : `${open}–21 HCP (or ${rule} by the Rule of ${ruleOf}), 3+ ${strain}: the longest suit, or the longer minor without a 5-card major`,
      { hcp: [open - 2, 21], len: { [strain]: isMajor(strain) ? 5 : 3 } },
    );
  if (level === 2 && strain !== 'notrump')
    return m(`Weak two: 6 ${strain}, ${span(...weak)} HCP${honours}`, { hcp: weak, len: { [strain]: 6 } });
  if (level === 3 && strain !== 'notrump') {
    // The aggressive style also opens three of a six-card major, not vulnerable, on 8 HCP or fewer.
    const six = pre > 0 && isMajor(strain);
    return m(`Preempt: ${six ? 6 : 7}+ ${strain}, ${span(...weak)} HCP${six ? ' (six cards only when not vulnerable, with 8 HCP or fewer)' : honours}`, { hcp: weak, len: { [strain]: six ? 6 : 7 } });
  }
  return null;
}

// ── Our side opened ────────────────────────────────────────────────────────

function constructive(v: StyledView, call: Call, fcSide = false): CallMeaning | null {
  const open = v.opening!;
  const partnerOpened = v.openerSeat === v.partner;
  const iAmOpener = v.openerSeat === v.seat;
  const meaning = same(open, 2, 'clubs')
    ? strongTwoClubs(v, call, partnerOpened, iAmOpener)
    : partnerOpened && !v.iHaveBid
      ? response(v, call, open, fcSide && same(open, 1, 'clubs'))
      : iAmOpener && v.partnerBids.length > 0
        ? openerRebid(v, call, open, v.style.openingHcpMin - 2)
        : partnerOpened && v.iHaveBid
          ? responderRebid(v, call, open)
          : iAmOpener
            ? openerAlone(v, call, open)
            : null;
  if (meaning) return meaning;
  if (call.kind !== 'pass') return null;
  return m(v.uncontested ? 'Nothing more to say' : 'Passes: nothing to add over the opponents\' bid');
}

/**
 * Opener's second call when partner has not bid and an opponent has
 * (bridgeBidder.ts openerInCompetition).
 */
function openerAlone(v: StyledView, call: Call, open: BidCall): CallMeaning | null {
  const { sb, partner, prior } = v;
  if (!sb || sb.by === v.seat || sb.by === partner || open.level !== 1 || open.strain === 'notrump') return null;
  const O = open.strain;
  const b = isBid(call) ? call : null;
  const partnerLast = [...prior].reverse().find((c) => c.seat === partner)?.call ?? null;
  if (partnerLast?.kind === 'double') {
    if (sb.strain === 'notrump') return call.kind === 'pass' ? m("Passes: partner's double of their notrump is for penalty") : null;
    if (!b || b.level > 3 || b.level !== cheapestLevel(sb, b.strain)) return null;
    if (isMajor(b.strain) && b.strain !== O) return m(`Answers the negative double: 4+ ${b.strain}`, { len: { [b.strain]: 4 } });
    if (b.strain === 'notrump') return m(`Answers the negative double: no major to show, ${sb.strain} stopped`);
    if (b.strain === O) return m(`Answers the negative double: no major to show, rebids ${O}`);
    return m(`Answers the negative double: no major to show, 4+ ${b.strain}`, { len: { [b.strain]: 4 } });
  }
  if (b && b.strain === O && b.level === cheapestLevel(sb, O) && b.level <= 3)
    return m(`Rebids ${O}: 6+ cards${b.level === 3 ? ', extra values' : ''}`, { len: { [O]: 6 } });
  const passedRound = prior.length >= 2 && prior.slice(-2).every((c) => c.call.kind === 'pass');
  if (call.kind === 'double' && passedRound && sb.strain !== 'notrump' && sb.level <= 2)
    return m(`Reopening double: for takeout, short in ${sb.strain}. Partner picks a suit, or passes with length in ${sb.strain}`, { forcing: 'round', max: { [sb.strain]: 2 } });
  return call.kind === 'pass' ? m('Passes: no six-card suit to rebid') : null;
}

/** The slam check's calls (bridgeBidder.ts slamTry): 4NT, or a slam bid outright. */
function slamCheck(v: StyledView, call: Call, agreements?: BiddingAgreements): CallMeaning | null {
  if (!isBid(call) || (v.openerSeat === v.partner && !v.iHaveBid)) return null;
  if (same(call, 4, 'notrump')) {
    const t = blackwoodTrump(v.prior, v.seat, agreements);
    return t
      ? m(`Blackwood: asks for aces, ${t} agreed`, { alert: true, forcing: 'round' })
      : m('Quantitative: invites 6NT; partner bids it with the top of the range shown');
  }
  // Four of a minor below game, once both partners have bid: a slam try that
  // agrees the suit (4NT would not ask for it). Partner signs off in five.
  const isMinor = (x: Strain): boolean => x === 'clubs' || x === 'diamonds';
  const strong = same(v.opening, 2, 'clubs'); // the strong 2♣ auction explains its own four-level bids
  if (v.uncontested && call.level === 4 && isMinor(call.strain) && v.myBids.length >= 1 && v.partnerBids.length >= 1 && v.sb && v.sb.by === v.partner && v.sb.level <= 3 &&
      v.myBids.length + v.partnerBids.length >= 3 && cheapestLevel(v.sb, call.strain) === 4 && !strong)
    return m(`Slam try in ${call.strain}: sets the suit and is forcing. Partner bids five without slam values`, { forcing: 'round' });
  if (v.uncontested && !strong && call.level === 5 && isMinor(call.strain) && v.sb && v.sb.by === v.partner && same(v.sb, 4, call.strain) && v.partnerBids.length >= 2)
    return m(`Game in ${call.strain}: no slam`);
  if (call.level >= 6)
    return m(call.strain === 'notrump' ? `${call.level === 7 ? 'Grand' : 'Small'} slam: the partnership holds ${call.level === 7 ? '37' : '33'}+ HCP` : 'Small slam: a fit and the values for twelve tricks');
  return null;
}

/**
 * The strong 2♣ auction, as bridgeBidder.ts strongTwoClubs bids it: 2♦ is the
 * negative reply (0–7 HCP), 8+ bids a suit or 2NT, and the auction runs to
 * game (the one stop: 2♣ – 2♦ – 2NT passed on 0–2).
 */
function strongTwoClubs(v: StyledView, call: Call, partnerOpened: boolean, iAmOpener: boolean): CallMeaning | null {
  const b = isBid(call) ? call : null;
  const gameIn = (s: Strain): number => (s === 'notrump' ? 3 : isMajor(s) ? 4 : 5);
  const P = v.partnerBids.at(-1) ?? null;
  // The caller's first call since the opening (a pass before partner opened does not count).
  const openedAt = v.prior.findIndex((c) => c.seat === v.openerSeat && isBid(c.call));
  const firstTurn = !v.prior.some((c, i) => i > openedAt && c.seat === v.seat);
  const partnerNegative = same(v.partnerBids[0], 2, 'diamonds');
  const iWasNegative = same(v.myBids[0], 2, 'diamonds');

  // Responder's first call.
  if (partnerOpened && firstTurn && b) {
    if (same(b, 2, 'diamonds'))
      return m('Negative: 0–7 HCP. Artificial, says nothing about diamonds; the auction still runs to game', { alert: true, hcp: [0, 7] });
    if (same(b, 2, 'notrump'))
      return m('Positive: 8+ HCP with no five-card major and no long minor to show', { hcp: [8, MAX_HCP], max: { hearts: 4, spades: 4 } });
    if (b.strain !== 'notrump' && b.level === (isMajor(b.strain) ? 2 : 3))
      return m(`Positive: 5+ ${b.strain} and 8+ HCP`, { hcp: [8, MAX_HCP], len: { [b.strain]: 5 } });
    return null;
  }

  // Opener's first rebid.
  if (iAmOpener && v.myBids.length === 1 && b) {
    const X = P && !partnerNegative && P.strain !== 'notrump' ? P.strain : null;
    if (X && b.strain === X) return m(`Agrees ${X}: 3+ card support. Forcing; slam is close`, { hcp: [22, MAX_HCP], len: { [X]: 3 } });
    const noFit = X ? { max: { [X]: 2 } } : {};
    const short = X ? `, fewer than three ${X}` : '';
    if (b.strain === 'notrump' && b.level <= 3) {
      const cheapest = (P && (P.level === 3 || P.strain === 'notrump')) ? 3 : 2;
      if (b.level === cheapest)
        return m(`Balanced 22–24${short}${cheapest === 2 && !partnerNegative && P ? '; forcing' : cheapest === 2 ? '; partner passes only with 0–2' : ''}`, {
          hcp: [22, 24],
          ...noFit,
          ...(cheapest === 2 && partnerNegative ? { forcing: 'no' as const } : {}),
        });
      if (cheapest === 2) return m(`Balanced 25+${short}`, { hcp: [25, MAX_HCP], ...noFit });
    }
    if (b.strain !== 'notrump' && b.level <= 4)
      return m(`Natural: ${b.strain} is the longest suit${short}; forcing to game`, { hcp: [22, MAX_HCP], len: { [b.strain]: 4 }, ...noFit });
    return null;
  }

  // Our auction from here only while partner holds the standing bid.
  // After interference the later calls are natural and carry no bounds.
  if (!v.uncontested) return b ? m(b.strain === 'notrump' ? 'Natural, over the interference' : `Natural: ${b.strain}, over the interference`) : null;
  if (!v.sb || v.sb.by !== v.partner || !P) return null;
  const below = v.sb.level < gameIn(v.sb.strain);
  if (call.kind === 'pass') {
    if (!below) return null;
    if (partnerOpened && iWasNegative && v.myBids.length === 1 && same(P, 2, 'notrump'))
      return m('A bust: 0–2 HCP, too little for game opposite 22–24', { hcp: [0, 2] });
    return m('Stops below game. The 2♣ opening forces to game, so the bots never pass here');
  }
  if (!b) return null;

  if (partnerOpened && v.myBids.length === 1) {
    if (iWasNegative) {
      if (P.strain === 'notrump') return same(b, 3, 'notrump') ? m('Game opposite 22–24: 3–7 HCP', { hcp: [3, 7] }) : null;
      const gameAt = gameIn(P.strain);
      const slow = P.level + 1 < gameAt;
      if (b.strain === P.strain) {
        if (b.level < gameAt) return m(`Raise: 3+ ${P.strain} and 4–7 HCP. Forcing: opener goes on to game`, { hcp: [4, 7], len: { [P.strain]: 3 } });
        return m(`Game: 3+ ${P.strain}${slow ? ' and a bust (0–3 HCP)' : ', 0–7 HCP'}`, { hcp: slow ? [0, 3] : [0, 7], len: { [P.strain]: 3 } });
      }
      if (same(b, 3, 'notrump')) return m(`No fit: fewer than three ${P.strain}, 0–7 HCP`, { hcp: [0, 7], max: { [P.strain]: 2 } });
      if (b.strain !== 'notrump' && b.level <= 3)
        return m(`Natural: 5+ ${b.strain}, fewer than three ${P.strain}, 0–7 HCP. Forcing to game`, { hcp: [0, 7], len: { [b.strain]: 5 }, max: { [P.strain]: 2 } });
      return null;
    }
    const mine = v.myBids[0]!.strain;
    if (P.strain === 'notrump') {
      if (same(b, 3, 'notrump')) return m('Game in notrump: no slam opposite the balanced hand');
      if (b.strain === mine && b.level === 4) return m(`Game in the six-card suit: 6+ ${b.strain}`, { len: { [b.strain]: 6 } });
      return null;
    }
    if (b.strain === P.strain && P.strain !== mine) return m(`Support: 3+ ${P.strain}${b.level < gameIn(P.strain) ? '. Forcing to game' : ''}`, { len: { [P.strain]: 3 } });
    if (b.strain === mine && mine !== 'notrump' && P.strain !== mine) {
      if (b.level <= (isMajor(mine) ? 4 : 3) && cheapestLevel(v.sb, 'notrump') <= 3) return m(`Rebids the suit: 6+ ${b.strain}, fewer than three ${P.strain}`, { len: { [b.strain]: 6 }, max: { [P.strain]: 2 } });
      return m(`Game in ${b.strain}: no fit for ${P.strain} and 3NT has gone by`, { max: { [P.strain]: 2 } });
    }
    if (b.strain === mine && P.strain === mine) return m('Game in the agreed suit: no slam');
    if (same(b, 3, 'notrump')) return m(`Game in notrump: fewer than three ${P.strain}`, { max: { [P.strain]: 2 } });
    return null;
  }
  if (b.strain !== 'notrump' && b.strain === P.strain) return m(`Game in ${b.strain}: no slam`);
  if (same(b, 3, 'notrump')) return m('Game in notrump: no fit found');
  if (iAmOpener && same(P, 3, 'notrump') && b.level === 4) return m(`Game in the long suit: 6+ ${b.strain}`, { len: { [b.strain]: 6 } });
  return null;
}

/**
 * Responder's call over an opponent's bid on top of partner's one-level suit
 * opening `O` (bridgeBidder.ts respondOverOvercall). `fcClub`: the opening was
 * the Forcing 1♣, which may be short, so a raise wants five.
 */
function freeBid(call: Call, O: StandardSuit, theirs: BidCall, fcClub: boolean, g: number): CallMeaning | null {
  const b = isBid(call) ? call : null;
  const T = theirs.strain;
  const L = theirs.level;
  const sup = isMajor(O) ? 3 : fcClub ? 5 : 4;
  const cl = (x: Strain): number => cheapestLevel(theirs, x);
  if (T === 'notrump') {
    if (call.kind === 'double') return m('Penalty double: 10+ HCP. Partner passes', { hcp: [10, MAX_HCP] });
    if (b && b.strain === O && b.level === cl(O) && b.level <= 2)
      return m(`Raise over their notrump: ${sup}+ ${O}, 5–9 HCP`, { hcp: [5, 9], len: { [O]: sup } });
    if (b && b.strain !== 'notrump' && b.strain !== O && b.level === cl(b.strain) && b.level <= 2)
      return m(`To play: 5+ ${b.strain}, 5–9 HCP (10+ would double). Not forcing`, { hcp: [5, 9], len: { [b.strain]: 5 } });
    return null;
  }
  if (call.kind === 'double') {
    if (L > 3) return null;
    const majors = (['hearts', 'spades'] as const).filter((M) => M !== O && M !== T);
    const min = L === 1 ? 6 : L === 2 ? 8 : 10;
    const shows = majors.length > 0 ? `usually 4+ ${majors.join(' or ')} (12+ may have no other call)` : 'values and no other call';
    return m(`Negative double: ${min}+ HCP, ${shows}. Partner bids`, {
      alert: true,
      hcp: [min, MAX_HCP],
      forcing: 'round',
    });
  }
  if (!b) return null;
  if (b.strain === O) {
    const own = cl(O);
    if (isMajor(O)) {
      if (b.level === 4 && own <= 4) return m(`Game raise: 3+ ${O}, ${13 - g}+ points`, { hcp: [6, MAX_HCP], len: { [O]: 3 } });
      if (b.level === 3 && own === 3) return m(`Raise over the overcall: 3+ ${O}, up to ${12 - Math.min(0, g)} points`, { hcp: [0, 12 - Math.min(0, g)], len: { [O]: 3 } });
      if (b.level === 3 && own < 3) return m(`Limit raise: invites game, 10–${12 - g} points with 3+ ${O}`, { hcp: [3, 12 - g], len: { [O]: 3 } });
    } else {
      if (b.level === 5) return m(`Game in ${O}: ${sup}+ ${O}, 15+ points`, { len: { [O]: sup } });
      if (b.level === 3 && own === 3) return m(`Raise over the overcall: ${sup}+ ${O}, up to 12 HCP`, { hcp: [0, 12], len: { [O]: sup } });
      if (b.level === 3 && own < 3) return m(`Limit raise: invites game, 10–12 points with ${sup}+ ${O}`, { hcp: [3, 12], len: { [O]: sup } });
    }
    if (b.level === 2 && own === 2) return m(`Single raise: ${sup}+ ${O}, 6–9 HCP (or weaker with 5-card support)`, { hcp: [0, isMajor(O) ? 9 : 12], len: { [O]: sup } });
    return null;
  }
  if (b.strain === 'notrump') {
    if (b.level === 1) return m(`7–10 HCP with ${T} stopped`, { hcp: [7, 10] });
    if (b.level === 2) return m(`Invites 3NT: 11–12 HCP with ${T} stopped`, { hcp: [11, 12] });
    if (b.level === 3 && L <= 3) return m(`To play: game values with ${T} stopped`, { hcp: [9, MAX_HCP] });
    return null;
  }
  if (b.strain === T || b.level !== cl(b.strain)) return null;
  if (b.level === 1) return m(`New suit: 4+ ${b.strain}, 6+ HCP, forcing`, { hcp: [6, MAX_HCP], len: { [b.strain]: 4 }, forcing: 'round' });
  if (b.level === 2) return m(`New suit over the overcall: 5+ ${b.strain}, 10+ HCP, forcing`, { hcp: [10, MAX_HCP], len: { [b.strain]: 5 }, forcing: 'round' });
  if (b.level === 3) return m(`New suit at the three level: 5+ ${b.strain}, 12+ HCP, forcing`, { hcp: [12, MAX_HCP], len: { [b.strain]: 5 }, forcing: 'round' });
  return null;
}

/** Responder's call over an opponent's suit bid on top of partner's 1NT (respondOverNotrumpInterference). */
function overNotrumpInterference(call: Call, theirs: BidCall): CallMeaning | null {
  const T = theirs.strain;
  if (T === 'notrump' || theirs.level > 3) return null;
  const b = isBid(call) ? call : null;
  if (call.kind === 'double') return m('Penalty double: 10+ HCP, no game to bid', { hcp: [10, MAX_HCP] });
  if (!b) return null;
  if (isMajor(b.strain) && b.strain !== T) {
    if (b.level === 4) return m(`To play: 6+ ${b.strain}, 8+ HCP`, { hcp: [8, MAX_HCP], len: { [b.strain]: 6 } });
    if (b.level === 3) return m(`5+ ${b.strain}, 10+ HCP, forcing: opener raises with three, else bids 3NT`, { hcp: [10, MAX_HCP], len: { [b.strain]: 5 }, forcing: 'round' });
    if (b.level === 2) return m(`To play: 5+ ${b.strain}, under 10 HCP. Stayman and transfers are off over the overcall`, { hcp: [0, 9], len: { [b.strain]: 5 } });
  }
  if (same(b, 3, 'notrump')) return m(`To play: 10+ HCP with ${T} stopped (or 13+)`, { hcp: [10, MAX_HCP] });
  if (same(b, 2, 'notrump')) return m(`Invites 3NT: 8–9 HCP with ${T} stopped`, { hcp: [8, 9] });
  return null;
}

/** Responder's first call opposite partner's opening. */
function response(v: StyledView, call: Call, open: BidCall, fcClub = false): CallMeaning | null {
  const O = open.strain;
  // The caller's style: a point lighter (or sounder) for game and for slam.
  const g = v.style.gameShade;
  const sl = v.style.slamShade;
  const b = isBid(call) ? call : null;
  const pass = call.kind === 'pass' && v.uncontested;

  // After my negative double.
  if (v.prior.some((c) => c.seat === v.seat && c.call.kind === 'double')) {
    if (b && b.strain === 'notrump') return m('Game in notrump after the negative double: 12+ HCP', { hcp: [12, MAX_HCP] });
    if (b && v.sb && b.strain === v.sb.strain) return m(`Raises partner's ${b.strain}: 4+ cards`, { len: { [b.strain]: 4 } });
    return call.kind === 'pass' ? m('Nothing more after the negative double') : null;
  }
  // Partner (the opener) doubled their suit again: an answer, not a free bid.
  const partnerLast = [...v.prior].reverse().find((c) => c.seat === v.partner)?.call ?? null;
  const theirs = v.sb && v.sb.by !== v.partner && v.sb.by !== v.seat ? v.sb : null;
  if (theirs && partnerLast?.kind === 'double' && !v.iHaveActed) {
    if (O === 'notrump' || theirs.strain === 'notrump') return call.kind === 'pass' ? m("Passes: partner's double is for penalty") : null;
    if (b) return m("Answers partner's reopening double: the longest suit");
    return call.kind === 'pass' ? m(`Passes the double for penalty: length in ${theirs.strain}`) : null;
  }
  // An opponent has bid over the opening: the free bids.
  if (theirs && open.level === 1) return O === 'notrump' ? overNotrumpInterference(call, theirs) : freeBid(call, O, theirs, fcClub, g);

  if (same(open, 1, 'notrump')) {
    if (same(b, 2, 'hearts')) return m('Transfer: shows 5+ spades and asks partner to bid 2♠', { alert: true, len: { spades: 5 }, forcing: 'round' });
    if (same(b, 2, 'diamonds')) return m('Transfer: shows 5+ hearts and asks partner to bid 2♥', { alert: true, len: { hearts: 5 }, forcing: 'round' });
    if (same(b, 2, 'clubs')) return m('Stayman: asks for a 4-card major; shows a 4-card major and 8+ HCP', { alert: true, hcp: [8, MAX_HCP], forcing: 'round' });
    if (same(b, 6, 'notrump')) return m(`Small slam: ${18 - sl}+ HCP, no 4-card major`, { hcp: [18 - sl, MAX_HCP] });
    if (same(b, 4, 'notrump')) return m(`Quantitative: invites 6NT with ${16 - sl}–${17 - sl} HCP`, { hcp: [16 - sl, 17 - sl] });
    if (same(b, 3, 'notrump')) return m(`To play: ${10 - g}–${15 - sl} HCP, no 4-card major`, { hcp: [10 - g, 15 - sl] });
    if (same(b, 2, 'notrump')) return m(`Invites 3NT: ${span(8, 9 - g)} HCP, no 4-card major`, { hcp: [8, 9 - g] });
    if (pass) return m('Passes 1NT: under 8 HCP, no 5-card major', { hcp: [0, 7] });
    return null;
  }
  if (same(open, 2, 'notrump')) {
    if (same(b, 6, 'notrump')) return m(`Small slam: ${13 - sl}+ HCP`, { hcp: [13 - sl, MAX_HCP] });
    if (same(b, 4, 'notrump')) return m(`Quantitative: invites 6NT with ${11 - sl}–${12 - sl} HCP`, { hcp: [11 - sl, 12 - sl] });
    if (same(b, 3, 'notrump')) return m(`To play: ${5 - g}–${10 - sl} HCP`, { hcp: [5 - g, 10 - sl] });
    if (pass) return m(`Passes 2NT: under ${5 - g} HCP`, { hcp: [0, 4 - g] });
    return null;
  }
  if (open.level === 2 && O !== 'clubs') {
    if (b && b.level === 4 && b.strain === O) return m(`Game: 3+ ${O} and 15+ HCP`, { hcp: [15, MAX_HCP], len: { [O]: 3 } });
    if (same(b, 3, 'notrump')) return m('To play: balanced 16+', { hcp: [16, MAX_HCP] });
    if (b && b.level === 4 && isMajor(b.strain) && b.strain !== O) return m(`To play: 6+ ${b.strain}, 14+ HCP`, { hcp: [14, MAX_HCP], len: { [b.strain]: 6 } });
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
    if (b.level === 3) return m(`Limit raise: invites game, 10–${12 - g} points with ${isMajor(O) ? '3' : '4'}+ ${O}`, { hcp: [3, 12 - g], len: { [O]: isMajor(O) ? 3 : 4 } });
    if (b.level === 4 && isMajor(O)) return m(`Game raise: ${13 - g}+ points with 3+ ${O}, no slam interest (under 13 HCP with four trumps)`, { hcp: [0, 15], len: { [O]: 3 } });
    if (b.level === 5) return m(`Game in ${O}: ${13 - g}+ points, 4+ support, unbalanced or strong`, { len: { [O]: 4 } });
  }
  if (isMajor(O) && same(b, 2, 'notrump'))
    return m(`Jacoby 2NT: 4+ ${O} and 13+ HCP, forcing to game; asks opener to describe`, { alert: true, hcp: [13, MAX_HCP], len: { [O]: 4 }, forcing: 'game' });
  if (isMajor(O) && b && b.strain !== 'notrump' && b.strain !== O && b.level === (strainRank(b.strain) > strainRank(O) ? 3 : 4))
    return m(`Splinter: 4+ ${O}, 10–15 HCP, and a singleton or void in ${b.strain}`, {
      alert: true,
      hcp: [10, 15],
      len: { [O]: 4 },
      max: { [b.strain]: 1 },
      forcing: 'round',
    });
  if (b && b.level === 1 && b.strain !== 'notrump' && strainRank(b.strain) > strainRank(O))
    return m(`New suit: 4+ ${b.strain}, 6+ HCP, forcing`, { hcp: [6, MAX_HCP], len: { [b.strain]: 4 }, forcing: 'round' });
  if (same(b, 1, 'notrump')) return m('6–10 HCP, no fit and nothing to show at the one level', { hcp: [6, 10] });
  if (same(b, 2, 'notrump')) return m(`Invites 3NT: ${span(11, 12 - g)} HCP, no fit`, { hcp: [11, 12 - g] });
  if (same(b, 3, 'notrump')) return m(`To play: ${13 - g}+ points, no major fit`, { hcp: [10, MAX_HCP] });
  if (b && b.level === 2 && b.strain !== 'notrump' && strainRank(b.strain) < strainRank(O))
    return m(`New suit at the two level: 4+ ${b.strain} (usually 5+), 11+ HCP, forcing`, { hcp: [11, MAX_HCP], len: { [b.strain]: 4 }, forcing: 'round' });
  if (pass) return m('Passes: under 6 HCP', { hcp: [0, 5] });
  return null;
}

function openerRebid(v: StyledView, call: Call, open: BidCall, openMin: number): CallMeaning | null {
  const O = open.strain;
  const P = v.partnerBids.at(-1)!;
  const b = isBid(call) ? call : null;
  const pass = call.kind === 'pass';
  const first = v.partnerBids[0]!;
  const g = v.style.gameShade;
  /** The fewest HCP an opening hand of this style holds (the Rule-of-20 openers). */
  const least = v.style.openingHcpMin - 3;
  // A notrump opening's continuations are its conventions (notrumpConventions).
  if (O === 'notrump') return pass ? m('Partner has placed the contract') : null;
  const freeResponse = v.partnerBids.length === 1 && firstBidOverInterference(v.prior, v.partner);
  // Partner bid to play over their notrump: pass, or run from a misfit.
  if (freeResponse && first.strain !== O && first.strain !== 'notrump' &&
      v.prior.slice(0, v.prior.findIndex((c) => c.seat === v.partner && c.call === first)).some((c) => c.seat !== v.seat && isBid(c.call) && c.call.strain === 'notrump')) {
    const R = first.strain;
    const at = v.sb ? cheapestLevel(v.sb, b?.strain ?? 'notrump') : 1;
    if (b && b.strain !== 'notrump' && b.strain !== O && b.strain !== R && b.level === at && b.level <= 3)
      return m(`A second suit: 5+ ${b.strain}, and a void or singleton in partner's ${R}. Partner passes or goes back to ${O}`, { len: { [b.strain]: 5 }, max: { [R]: 1 } });
    if (b && b.strain === O && b.level === at && b.level <= 3) return m(`Rebids ${O}: 6+ cards, at most two ${R}`, { len: { [O]: 6 }, max: { [R]: 2 } });
    if (pass) return m("Passes: partner's bid over their notrump was to play");
    return null;
  }
  const uncontestedResponse = !freeResponse && !contestedBeforeFirstBid(v.prior, v.partner);
  const jacoby = uncontestedResponse && open.level === 1 && isMajor(O) && same(first, 2, 'notrump');
  const splinter = uncontestedResponse && open.level === 1 && isMajor(O) && first.strain !== 'notrump' && first.strain !== O &&
    first.level === (strainRank(first.strain) > strainRank(O) ? 3 : 4);
  if (jacoby && v.myBids.length === 1 && v.partnerBids.length === 1 && b) {
    if (b.level === 3 && b.strain !== O && b.strain !== 'notrump')
      return m(`Answers Jacoby: a singleton or void in ${b.strain}`, { alert: true, max: { [b.strain]: 1 } });
    if (same(b, 3, O)) return m('Answers Jacoby: 18+ HCP, no singleton or void', { hcp: [18, MAX_HCP] });
    if (same(b, 3, 'notrump')) return m('Answers Jacoby: 15–17 HCP, no singleton or void', { hcp: [15, 17] });
    if (same(b, 4, O)) return m('Answers Jacoby: a minimum (under 15 HCP), no singleton or void', { hcp: [0, 14] });
  }
  if ((jacoby || splinter) && b && b.strain === O) return m(`Settles in game: no slam opposite partner's ${jacoby ? 'Jacoby 2NT' : 'splinter'}`);
  if (P.strain === O && P.level > open.level) {
    if (P.level === 2) {
      if (b && b.level === 3 && b.strain === O) return m('Invites game: 16–17 points');
      if (b && (b.level === 4 || b.level === 5 || same(b, 3, 'notrump'))) return m(`Game: ${18 - g}+ points opposite a single raise`);
      if (pass) return m('Minimum: no game opposite a single raise');
    }
    if (P.level === 3) {
      if (same(b, 4, 'notrump')) return m('Blackwood: asks for aces; slam values opposite a limit raise', { alert: true, forcing: 'round' });
      if (b) return m('Accepts the invitation: game');
      if (pass) return m('Declines the invitation: a minimum');
    }
    return pass ? m('Game is reached') : null;
  }
  if (same(P, 1, 'notrump')) {
    if (same(b, 2, 'notrump')) return m(`Invites 3NT: ${span(16, 17 - g)} HCP`, { hcp: [16, 17 - g] });
    if (b && (same(b, 3, 'notrump') || (b.level === 4 && isMajor(b.strain)))) return m(`Game: ${18 - g}+ HCP`, { hcp: [18 - g, MAX_HCP] });
    if (pass) return m('Minimum: no game opposite 6–10');
    if (b && b.strain === O && b.level <= 3 && v.sb && b.level === cheapestLevel(v.sb, O)) return m(`Rebids ${O}: 6+ cards`, { len: { [O]: 6 } });
  }
  if (same(P, 2, 'notrump')) {
    if (same(b, 3, 'notrump')) return m('Accepts the invitation: 14+ HCP', { hcp: [14, MAX_HCP] });
    if (pass) return m('Declines the invitation: a minimum', v.uncontested ? { hcp: [0, 13] } : {});
  }
  const mySecond = v.myBids.slice(1).find((x) => x.strain === P.strain && x.strain !== 'notrump' && x.strain !== O);
  if (mySecond && P.level > mySecond.level && b) return m(b.strain === P.strain ? `Raises ${P.strain} further: extra values` : 'Game');
  if (P.level === 3 && P.strain !== 'notrump' && P.strain !== O && freeResponse && b && v.sb && v.sb.by === v.partner) {
    if (b.strain === P.strain && b.level === 4) return m(`Raises ${P.strain}: 3+ cards`, { len: { [P.strain]: 3 } });
    if (same(b, 3, 'notrump')) return m(`No fit for ${P.strain}: to play`);
    if (b.strain === O && b.level === cheapestLevel(v.sb, O)) return m(`Rebids ${O}: no fit for ${P.strain}`);
  }
  if (P.level >= 3) return pass ? m('Partner has placed the game') : null;
  const R = P.strain;
  if (R !== 'notrump' && R !== O && b) {
    const sb = v.sb!;
    // Their bid came over partner's response: some rebids are pushed a level up.
    const pushed = sb.by !== v.partner;
    if (b.strain === R) {
      if (pushed && P.level === 1 && b.level === 3 && cheapestLevel(sb, R) === 3)
        return m(`Raises ${R} over their bid: 4+ ${R}, 14–18 HCP`, { hcp: [14, 18], len: { [R]: 4 } });
      if (b.level === 4) return m(`Raises to game: 4+ ${R}, 19+ HCP`, { hcp: [19, MAX_HCP], len: { [R]: 4 } });
      if (open.level > 1) return m(`Raises ${R}: 4+ cards`, { len: { [R]: 4 } });
      if (b.level === P.level + 1 && P.level >= 2) return m(`Raise: 4+ ${R}, up to 18 HCP`, { hcp: [least, 18], len: { [R]: 4 } });
      if (b.level === P.level + 1) return m(`Simple raise: 4+ ${R}, a minimum (under 16 HCP)`, { hcp: [least, 15] as const, len: { [R]: 4 } });
      if (b.level === 3) return m(`Jump raise: 4+ ${R}, 16–18 HCP, invites game`, { hcp: [16, 18], len: { [R]: 4 } });
    }
    if (open.level > 1) return b.strain === O ? m(`Rebids ${O}`) : null;
    if (b.strain !== 'notrump' && b.strain !== O) {
      const minLevel = cheapestLevel(sb, b.strain);
      if (b.level > minLevel + 1 && b.level === 4 && !isMajor(b.strain))
        return m(`Slam try in ${b.strain}: a long, solid suit of its own. Forcing; partner bids five without slam values`, { len: { [b.strain]: 6 }, forcing: 'round' });
      if (b.level === minLevel + 1 && P.level === 1)
        return m(`Jump shift: 4+ ${b.strain}, 19+ HCP, forcing to game`, { hcp: [19, MAX_HCP], len: { [b.strain]: 4 }, forcing: 'game' });
      if (b.level === 1) return m(`New suit: 4+ ${b.strain}, up to 18 HCP`, { hcp: [least, 18], len: { [b.strain]: 4 } });
      if (b.level === 2 && strainRank(b.strain) > strainRank(O))
        return m(`Reverse: 4+ ${b.strain}, longer ${O}, 16–18 HCP. Forcing for one round`, { hcp: [16, 18], len: { [b.strain]: 4 }, forcing: 'round' });
      if (b.level === 2) return m(`Second suit: 4+ ${b.strain}, up to 18 HCP`, { hcp: [least, 18], len: { [b.strain]: 4 } });
      if (b.level === 3 && b.level === minLevel) return m(`A second suit: 4+ ${b.strain}`, { len: { [b.strain]: 4 } });
    }
    if (same(b, 1, 'notrump')) return m(`Balanced minimum (${openMin}–17), no fit`, { hcp: [openMin, 17] });
    if (same(b, 2, 'notrump'))
      return v.sb && v.sb.level === 1 && v.sb.strain !== 'notrump' ? m('Balanced, no fit: 18–21 HCP', { hcp: [18, 21] }) : m('Balanced, no fit (1NT was not available)', { hcp: [openMin, 21] });
    if (b.strain === O) {
      const at = cheapestLevel(sb, O);
      if (b.level > at) return m(`Jump rebid: 6+ ${O}; 16+ HCP or a hand with five losers or fewer`, { len: { [O]: 6 } });
      if (b.level > open.level + 1)
        return isMajor(O)
          ? m(`Rebids ${O} a level higher over the bidding: usually six cards (five when partner's bid forced a rebid and there was no other)`, { len: { [O]: 5 } })
          : m(`Rebids ${O} a level higher over the bidding: 6+ cards`, { len: { [O]: 6 } });
      return m(`Rebids ${O}: a minimum`);
    }
    return null;
  }
  return null;
}

function responderRebid(v: StyledView, call: Call, open: BidCall): CallMeaning | null {
  const O = open.strain;
  const P = v.partnerBids.at(-1)!;
  const b = isBid(call) ? call : null;
  const pass = call.kind === 'pass';
  // The lighter style places the game a point sooner; the sounder one does not wait for a fourteenth.
  const light = Math.max(0, v.style.gameShade);
  if (P.strain === O && O !== 'notrump' && P.level === 3) {
    if (b && b.level >= (b.strain === 'notrump' ? 3 : isMajor(b.strain) ? 4 : 5)) return m('Accepts the invitation: game');
    if (pass) return m('Declines the invitation');
  }
  if (same(open, 1, 'notrump') && v.sb && v.sb.by !== v.partner && v.sb.by !== v.seat && v.myBids.length === 1 && v.partnerBids.length === 1) {
    if (call.kind === 'double') return m('Penalty double: expects to defeat the contract');
    const first = v.myBids[0]!;
    const asked = first.level === 2 && first.strain !== 'notrump' && first.strain !== 'spades';
    if (asked && !firstBidOverInterference(v.prior, v.seat)) return overNotrumpInterference(call, v.sb);
  }
  if (open.level === 1 && isMajor(O) && same(v.myBids[0], 2, 'notrump') && b && b.strain === O && !contestedBeforeFirstBid(v.prior, v.seat))
    return m('Settles in game: no slam after the Jacoby answer');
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
  if (b && P.strain !== 'notrump' && P.strain !== O && isMajor(P.strain) && b.strain === P.strain && b.level <= 4 && v.partnerBids.length === 2)
    return m(`Raises partner's second suit: 3+ ${P.strain} (four below game)`, { len: { [P.strain]: 3 } });
  if (b && P.strain !== 'notrump' && b.strain === P.strain) return m(`Raises ${P.strain}: a fit`);
  const mine = v.myBids[0]!;
  const jumpShift = v.partnerBids.length === 2 && mine.level === 1 && P.strain !== O && P.strain !== 'notrump' &&
    jumpedAt(v.prior, v.prior.findIndex((c) => c.seat === v.partner && c.call === P));
  if (same(b, 3, 'notrump')) return jumpShift ? m("Game opposite partner's jump shift") : m(`Game in notrump: ${13 - light}+ HCP`, { hcp: [13 - light, MAX_HCP] });
  if (b && (b.level === 4 || b.level === 5)) return m('Game');
  if (b && b.strain === mine.strain && b.strain !== 'notrump' && P.strain !== b.strain && b.level <= 3 && v.sb && b.level === cheapestLevel(v.sb, b.strain) && v.myBids.length === 1)
    return m(`Rebids ${b.strain}: 6+ cards, no game interest`, { len: { [b.strain]: 6 } });
  if (b && b.level === 3 && b.strain !== 'notrump') return m('Invites game');
  return pass ? m('No further interest') : null;
}

// ── The opponents opened ───────────────────────────────────────────────────

function competitive(v: StyledView, call: Call): CallMeaning | null {
  const { sb, partner, prior } = v;
  if (!sb) return null;
  const b = isBid(call) ? call : null;
  const partnerLast = [...prior].reverse().find((c) => c.seat === partner)?.call ?? null;
  const sbOurs = sb.by === v.seat || sb.by === partner;
  if (partnerLast?.kind === 'double' && !v.iHaveActed && !sbOurs) {
    const threeWasLegal = (st: Strain): boolean => sb.level < 3 || (sb.level === 3 && strainRank(st) > strainRank(sb.strain));
    if (b && b.level === 4 && isMajor(b.strain) && threeWasLegal(b.strain)) {
      // Over a three-level bid of theirs, four of a major is also the jump that shows 11+.
      const min = cheapestLevel(sb, b.strain) >= 3 ? 11 : 13;
      return m(`Game opposite partner's takeout double: 4+ ${b.strain}, ${min}+ HCP`, { hcp: [min, MAX_HCP], len: { [b.strain]: 4 } });
    }
    if (same(b, 3, 'notrump') && sb.level < 3) return m(`Game opposite partner's takeout double: 13+ HCP, ${sb.strain} stopped`, { hcp: [13, MAX_HCP] });
    if (b) return m("Answers partner's takeout double: the longest unbid suit (a jump shows 11+)");
  }
  if (v.iHaveActed && b && b.level === 4 && isMajor(b.strain) && same(sb, sb.level, b.strain) && sb.by === partner)
    return m(`Game: a good hand (${16 - v.style.competeShade}+ or six losers) opposite partner's ${b.strain}`);
  if (v.iHaveActed) return call.kind === 'pass' ? m('Has already described the hand') : null;
  if (sbOurs) {
    if (b && sb.strain !== 'notrump' && b.strain === sb.strain) {
      if (b.level === 4 && isMajor(sb.strain)) return m(`Raises partner to game: 3+ ${sb.strain}, 13+ points`, { len: { [sb.strain]: 3 } });
      if (b.level === sb.level + 2) return m(`Preemptive raise: 4+ ${sb.strain}, under 10 HCP`, { hcp: [0, 9], len: { [sb.strain]: 4 } });
      return m(`Raises partner: 3+ ${sb.strain}, 6+ HCP`, { hcp: [6, MAX_HCP], len: { [sb.strain]: 3 } });
    }
    if (same(b, 2, 'clubs') && same(sb, 1, 'notrump')) return m('Stayman: asks for a 4-card major (8+ HCP)', { alert: true, hcp: [8, MAX_HCP] });
    if (same(sb, 1, 'notrump') && sb.by === partner && same(b, 3, 'notrump')) return m("Game opposite partner's 1NT overcall: 9+ HCP", { hcp: [9, MAX_HCP] });
    if (same(sb, 1, 'notrump') && sb.by === partner && same(b, 2, 'notrump')) return m("Invites game opposite partner's 1NT overcall: 7–8 HCP", { hcp: [7, 8] });
    return call.kind === 'pass' ? m("No raise of partner's suit") : null;
  }
  // Partner overcalled in a suit and the next hand bid over it: a raise.
  const pSuit = v.partnerBids.length === 1 && v.partnerBids[0]!.strain !== 'notrump' && v.openerSeat === partner ? v.partnerBids[0]!.strain : null;
  if (b && pSuit && b.strain === pSuit && b.level === cheapestLevel(sb, pSuit) && b.level <= 3)
    return b.level <= 2
      ? m(`Raises partner's overcall: 3+ ${pSuit}, 6+ HCP`, { hcp: [6, MAX_HCP], len: { [pSuit]: 3 } })
      : m(`Raises partner's overcall to the three level: 4+ ${pSuit}`, { hcp: [5, MAX_HCP], len: { [pSuit]: 4 } });
  if (call.kind === 'pass') return m('No overcall or takeout double');
  // The pass-out seat (their bid, then two passes) acts on three fewer points.
  let sbIndex = -1;
  for (let i = prior.length - 1; i >= 0; i--) if (isBid(prior[i]!.call)) { sbIndex = i; break; }
  const afterOpening = sb.level === 1 && sb.strain !== 'notrump';
  const balancing = afterOpening && prior.length - sbIndex === 3 && prior.slice(sbIndex + 1).every((c) => c.call.kind === 'pass');
  const light = balancing ? 3 : 0;
  const where = balancing ? ' (balancing: three points lighter)' : '';
  // The caller's style moves how light it competes (bridgeBidder.ts `compete`) and how weak it jumps.
  const c = v.style.competeShade;
  const jumpMin = 5 - v.style.preemptShade;
  if (call.kind === 'double' && afterOpening)
    return m(`Takeout: ${13 - c - light}+ HCP, short in ${sb.strain}, 3+ cards in every other suit${where}`, {
      hcp: [13 - c - light, MAX_HCP],
      len: Object.fromEntries((['clubs', 'diamonds', 'hearts', 'spades'] as const).filter((s) => s !== sb.strain).map((s) => [s, 3])),
      forcing: 'round',
    });
  if (same(b, 1, 'notrump') && afterOpening)
    return m(`Balanced ${15 - c - light}–${18 - light} with ${sb.strain} stopped${where}`, { hcp: [15 - c - light, 18 - light] });
  if (b && b.strain !== 'notrump') {
    const minLevel = strainRank(b.strain) > strainRank(sb.strain) ? sb.level : sb.level + 1;
    if (afterOpening && !balancing && b.level === minLevel + 1 && b.level <= 3)
      return m(`Weak jump overcall: 6+ ${b.strain}, ${jumpMin}–10 HCP`, { hcp: [jumpMin, 10], len: { [b.strain]: 6 } });
    if (b.level === 1) return m(`Overcall: 5+ ${b.strain}, ${8 - c - light}+ HCP${where}`, { hcp: [8 - c - light, MAX_HCP], len: { [b.strain]: 5 } });
    if (b.level === 2) return m(`Overcall: 5+ ${b.strain}, ${10 - c - light}+ HCP${where}`, { hcp: [10 - c - light, MAX_HCP], len: { [b.strain]: 5 } });
    if (b.level === 3) return m(`Overcall at the three level: 6+ ${b.strain}, ${13 - c}+ HCP`, { hcp: [13 - c, MAX_HCP], len: { [b.strain]: 6 } });
  }
  return null;
}

// ── Anything off the bots' map ─────────────────────────────────────────────

function natural(v: StyledView, call: Call): CallMeaning {
  switch (call.kind) {
    case 'pass':
      return m('Nothing to show');
    case 'double': {
      const partnerBid = v.partnerBids.length > 0;
      return m(partnerBid || v.iHaveActed ? 'Penalty double: expects to defeat the contract' : 'Takeout double');
    }
    case 'redouble':
      return m('Redouble: confident the contract makes');
    case 'bid': {
      // A style that sacrifices (bridgeBidder.ts `sacrifice`): five of a suit
      // its side has bid, over the opponents' game.
      const sb = v.sb;
      const x = call.strain;
      if (v.style.sacrifices && sb && sb.by !== v.seat && sb.by !== v.partner && call.level === 5 && x !== 'notrump' &&
          sb.level >= (sb.strain === 'notrump' ? 3 : isMajor(sb.strain) ? 4 : 5) &&
          (v.myBids.some((b) => b.strain === x) || v.partnerBids.some((b) => b.strain === x)))
        return m(`Bids on over their game: a big fit in ${x}. Often a sacrifice, expecting to go down for less than their game is worth`);
      return call.strain === 'notrump' ? m(`Natural: ${bidText(call)}`) : m(`Natural: ${call.strain}`);
    }
  }
}


// ── What a seat has shown, and what 4NT asks ───────────────────────────────
//
// The bidder reads its partner the way a human does: from the explanations.
// `shownBy` folds every call a seat has made into one HCP range and the suit
// lengths it promised, so the slam check (bridgeBidder.ts) can ask "what does
// partner hold?" from public information only. Because tests/bridgeExplain
// holds every bound to the hand that bid it, these ranges are true of the bots.

export interface Shown {
  /** The HCP range the seat's calls have shown, inclusive. */
  readonly hcp: readonly [number, number];
  /** The most cards shown per suit (a natural suit bid with no stated length counts three). */
  readonly len: Readonly<Record<StandardSuit, number>>;
  /** The fewest cards a call capped per suit (a splinter's singleton: 1); 13 = no cap. */
  readonly maxLen: Readonly<Record<StandardSuit, number>>;
  /** The seat has bid notrump naturally (a 1NT/2NT opening, a notrump rebid, a 3NT response). */
  readonly naturalNT: boolean;
  /** The seat's last natural suit bid, or null. */
  readonly lastSuit: StandardSuit | null;
}

const SUITS4 = ['clubs', 'diamonds', 'hearts', 'spades'] as const;

/** Everything `seat` has shown with its calls in `calls` (all of them; pass a prefix to stop earlier). */
export function shownBy(
  calls: readonly SeatedCall[],
  seat: SeatedCall['seat'],
  agreements?: BiddingAgreements,
  partnerships: Partnerships = CROSS_TABLE,
): Shown {
  let lo = 0;
  let hi = MAX_HCP;
  const len: Record<StandardSuit, number> = { clubs: 0, diamonds: 0, hearts: 0, spades: 0 };
  const maxLen: Record<StandardSuit, number> = { clubs: 13, diamonds: 13, hearts: 13, spades: 13 };
  let naturalNT = false;
  let lastSuit: StandardSuit | null = null;
  calls.forEach((sc, i) => {
    if (sc.seat !== seat) return;
    const mm = describeCall(calls, i, agreements, partnerships);
    if (mm.hcp) {
      const nlo = Math.max(lo, mm.hcp[0]);
      const nhi = Math.min(hi, mm.hcp[1]);
      // Ranges from one bidder never conflict; if two ever do, trust the later call.
      if (nlo <= nhi) [lo, hi] = [nlo, nhi];
      else [lo, hi] = [mm.hcp[0], mm.hcp[1]];
    }
    for (const s of SUITS4) {
      const min = mm.minLength?.[s];
      if (min !== undefined) len[s] = Math.max(len[s], min);
      const max = mm.maxLength?.[s];
      if (max !== undefined) maxLen[s] = Math.min(maxLen[s], max);
    }
    const c = sc.call;
    if (isBid(c) && !mm.alert) {
      if (c.strain === 'notrump') {
        if (c.level <= 3) naturalNT = true;
      } else if (c.level <= 4) {
        lastSuit = c.strain;
        if (mm.minLength?.[c.strain] === undefined) len[c.strain] = Math.max(len[c.strain], 3);
      }
    }
  });
  return { hcp: [lo, hi], len, maxLen, naturalNT, lastSuit };
}

/**
 * Must `seat` bid now? True when partner's last call is one this seat may not
 * pass: the next hand passed, and that call's explanation is forcing, or the
 * partnership is in a game force (an earlier call of either partner said so)
 * and partner's bid is still below game. The bidder obeys it
 * (bridgeBidder.ts forcedCall), so the bots do what the explanations say.
 */
export function partnerForces(
  prior: readonly SeatedCall[],
  seat: SeatedCall['seat'],
  agreements?: BiddingAgreements,
  partnerships: Partnerships = CROSS_TABLE,
): boolean {
  const n = prior.length;
  if (n < 2 || prior[n - 1]!.call.kind !== 'pass') return false;
  const v = auctionView(prior, seat, partnerships);
  const pc = prior[n - 2]!;
  if (pc.seat !== v.partner || pc.call.kind === 'pass' || pc.call.kind === 'redouble') return false;
  const mm = describeCall(prior, n - 2, agreements, partnerships);
  if (mm.forcing === 'no') return false;
  if (mm.forcing) return true;
  if (!isBid(pc.call)) return false;
  const gameAt = pc.call.strain === 'notrump' ? 3 : isMajor(pc.call.strain) ? 4 : 5;
  if (pc.call.level >= gameAt) return false;
  return prior.some((c, i) => i < n - 2 && (c.seat === seat || c.seat === v.partner) && c.call.kind !== 'pass' && describeCall(prior, i, agreements, partnerships).forcing === 'game');
}

/**
 * What a 4NT bid by `asker` asks, from the calls before it: Blackwood (aces)
 * with the suit it returns as trumps, or a quantitative notrump raise (null).
 *   1. A suit both partners have shown is agreed: Blackwood for it.
 *   2. Else, if the 4NT bidder's partner has bid notrump naturally: quantitative.
 *   3. Else Blackwood for the partner's last natural suit (the asker supports it),
 *      or the asker's own last suit.
 * Both partners compute this from public calls, so the asker and the answerer
 * always agree on the trump suit.
 */
export function blackwoodTrump(
  prior: readonly SeatedCall[],
  asker: SeatedCall['seat'],
  agreements?: BiddingAgreements,
  partnerships: Partnerships = CROSS_TABLE,
): StandardSuit | null {
  const v = auctionView(prior, asker, partnerships);
  const a = shownBy(prior, asker, agreements, partnerships);
  const p = shownBy(prior, v.partner, agreements, partnerships);
  let agreed: StandardSuit | null = null;
  let best = 0;
  for (const s of SUITS4) {
    if (a.len[s] >= 2 && p.len[s] >= 2 && a.len[s] + p.len[s] >= best) {
      best = a.len[s] + p.len[s];
      agreed = s;
    }
  }
  if (agreed) return agreed;
  if (p.naturalNT) return null;
  return p.lastSuit ?? a.lastSuit;
}

/**
 * Plain Blackwood steps (Jeff's choice, 2026-12-06): the answer to 4NT for
 * `count` aces, and to 5NT (one level up) for `count` kings. ♣ = 0 or 4,
 * ♦ = 1, ♥ = 2, ♠ = 3.
 */
export function blackwoodStep(count: number): StandardSuit {
  return count === 1 ? 'diamonds' : count === 2 ? 'hearts' : count === 3 ? 'spades' : 'clubs';
}

/** The counts a Blackwood step can mean (♣ = 0 or 4, ♦ = 1, ♥ = 2, ♠ = 3). */
export function countsFromStep(step: Strain): readonly number[] {
  return step === 'diamonds' ? [1] : step === 'hearts' ? [2] : step === 'spades' ? [3] : [0, 4];
}
