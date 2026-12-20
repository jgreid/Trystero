// The Forcing 1♣ explained: what each call of a side playing it means. The
// mirror of the bidder in bridgeForcingClub.ts (see its header for the system);
// tests/bridgeExplain.test.ts holds every bound here to the bidder's hands.

import type { Call } from '../core/types.js';
import { type AuctionView, type CallMeaning, m, MAX_HCP as MAX, same } from './bridgeAuctionView.js';
import { forcingClubOwns } from './bridgeForcingClub.js';

/** The explanation of `call` under the Forcing 1♣, or null where Standard American explains it. */
export function describeForcingClub(v: AuctionView, call: Call, openHcpMin = 13): CallMeaning | null {
  if (!forcingClubOwns(v)) return null;
  // The opener's minimum moves with the caller's style (its `openingHcpMin`;
  // 13 is Standard): every figure that states it is written from `lo`.
  const d = openHcpMin - 13;
  const lo = (n: number): number => n + d;
  const light = `${lo(10)}–${lo(11)} by the Rule of ${lo(20)}`;
  const b = call.kind === 'bid' ? call : null;
  const pass = call.kind === 'pass';

  if (v.sb === null) {
    if (same(b, 1, 'clubs'))
      return m(`Forcing 1♣: balanced ${lo(12)}–16 (no 5-card major), or balanced 18–19, or 5+ clubs, or 4-4-1-4 (${light}); partner must answer`, {
        alert: true,
        hcp: [lo(10), 21],
        forcing: 'round',
      });
    if (same(b, 1, 'diamonds'))
      return m(`5+ diamonds, or four in a 4-4-4-1; ${lo(12)}–21 HCP (${light})`, { hcp: [lo(10), 21], len: { diamonds: 4 } });
    if (b && b.level === 1 && (b.strain === 'hearts' || b.strain === 'spades'))
      return m(`5+ ${b.strain} when balanced, else ${b.strain} is the longest suit; ${lo(12)}–21 HCP (${light})`, { hcp: [lo(10), 21], len: { [b.strain]: 4 } });
    return null; // 1NT, 2♣, 2NT, weak twos, preempts, pass: Standard American (with the 1♣ note on 1NT)
  }

  const partnerOpened = v.openerSeat === v.partner;
  const P = v.partnerBids.at(-1) ?? null;
  const rhoBid = v.sb !== null && v.sb.by !== v.partner && v.sb.by !== v.seat;

  if (partnerOpened && !v.iHaveBid) {
    if (v.iHaveActed) return pass ? m('Has already acted') : null;
    if (rhoBid) return pass ? m('Passes: nothing to show over their bid') : null;
    if (same(b, 1, 'diamonds')) return m('Negative: 0–7 HCP, any shape (says nothing about diamonds)', { alert: true, hcp: [0, 7] });
    if (b && b.level === 1 && (b.strain === 'hearts' || b.strain === 'spades'))
      return m(`Positive: 4+ ${b.strain}, 8+ HCP, forcing`, { hcp: [8, MAX], len: { [b.strain]: 4 }, forcing: 'round' });
    if (same(b, 1, 'notrump')) return m('Positive: balanced 8–10, no 4-card major', { hcp: [8, 10] });
    if (same(b, 2, 'notrump')) return m('Balanced 11–12, no 4-card major', { hcp: [11, 12] });
    if (same(b, 3, 'notrump')) return m('To play: balanced 13+, no 4-card major', { hcp: [13, MAX] });
    if (same(b, 2, 'clubs') || same(b, 2, 'diamonds'))
      return m(`Positive: 5+ ${b!.strain}, 8+ HCP, no 4-card major`, { hcp: [8, MAX], len: { [b!.strain]: 5 } });
    return null;
  }

  if (v.openerSeat === v.seat && v.myBids.length === 1 && P) {
    if (same(P, 1, 'diamonds')) {
      if (same(b, 2, 'notrump')) return m('Balanced 18–19: invites 3NT', { hcp: [18, 19] });
      if (same(b, 3, 'clubs')) return m('Long clubs, 17+ HCP: invites 3NT', { hcp: [17, MAX], len: { clubs: 5 } });
      if (b && b.level === 1 && (b.strain === 'hearts' || b.strain === 'spades'))
        return m(`4+ ${b.strain}; up to 17 HCP, or 18+ with a singleton. Not forcing`, { hcp: [lo(10), 21], len: { [b.strain]: 4 } });
      if (same(b, 2, 'clubs')) return m(`Long clubs (5+), ${lo(10)}–16 HCP, no 4-card major; not forcing`, { hcp: [lo(10), 16], len: { clubs: 5 } });
      if (same(b, 1, 'notrump')) return m(`Balanced ${lo(11)}–16, no 4-card major; not forcing`, { hcp: [lo(11), 16] });
    }
    if (P.level === 1 && (P.strain === 'hearts' || P.strain === 'spades')) {
      const M = P.strain;
      if (b && b.strain === M) {
        if (b.level === 2) return m(`Raise: 4+ ${M}, ${lo(10)}–14 HCP`, { hcp: [lo(10), 14], len: { [M]: 4 } });
        if (b.level === 3) return m(`Jump raise: 4+ ${M}, 15–16 HCP, invites game`, { hcp: [15, 16], len: { [M]: 4 } });
        if (b.level === 4) return m(`Game: 4+ ${M}, 17+ HCP`, { hcp: [17, MAX], len: { [M]: 4 } });
      }
      if (same(b, 1, 'spades')) return m('4+ spades, fewer than four hearts', { len: { spades: 4 } });
      if (same(b, 1, 'notrump')) return m(`Balanced ${lo(11)}–14, fewer than four ${M}`, { hcp: [lo(11), 14] });
      if (same(b, 2, 'notrump')) return m(`Balanced 15–16, fewer than four ${M}`, { hcp: [15, 16] });
      if (same(b, 3, 'notrump')) return m('Balanced 18–19', { hcp: [18, 19] });
      if (same(b, 2, 'clubs')) return m(`Long clubs, ${lo(10)}–16 HCP`, { hcp: [lo(10), 16], len: { clubs: 5 } });
      if (same(b, 3, 'clubs')) return m('Long clubs, 17+ HCP', { hcp: [17, MAX], len: { clubs: 5 } });
    }
    if (same(P, 1, 'notrump')) {
      if (same(b, 3, 'notrump')) return m('Game: 17+ HCP', { hcp: [17, MAX] });
      if (same(b, 2, 'clubs')) return m('Long clubs, to play', { len: { clubs: 5 } });
      if (same(b, 2, 'notrump')) return m('Invites 3NT: balanced 15–16', { hcp: [15, 16] });
      if (pass) return v.uncontested ? m(`Balanced ${lo(11)}–14: no game opposite 8–10`, { hcp: [lo(11), 14] }) : m('Passes: nothing to add over their bid');
    }
    if (P.level === 2 && (P.strain === 'clubs' || P.strain === 'diamonds')) {
      if (same(b, 3, 'notrump')) return m('Game: 17+ HCP', { hcp: [17, MAX] });
      if (same(b, 2, 'notrump')) return m(`${lo(10)}–16 HCP: partner bids 3NT with 11+`, { hcp: [lo(10), 16] });
    }
    if (same(P, 2, 'notrump')) {
      if (same(b, 3, 'notrump')) return m('Accepts the invitation: 14+ HCP', { hcp: [14, MAX] });
      if (pass) return v.uncontested ? m('Declines the invitation: under 14 HCP', { hcp: [lo(10), 13] }) : m('Passes: nothing to add over their bid');
    }
    return pass ? m('Nothing more to show') : null;
  }

  if (partnerOpened && v.myBids.length === 1 && P && v.partnerBids.length === 2) {
    const mine = v.myBids[0]!;
    if (same(mine, 1, 'diamonds')) {
      if (same(b, 3, 'notrump')) return m('Accepts the game try: 6–7 HCP', { hcp: [6, 7] });
      if (b && b.level === 2 && same(P, 1, b.strain)) return m(`Raise: 4+ ${b.strain}, 4–7 HCP`, { hcp: [4, 7], len: { [b.strain]: 4 } });
      if (same(b, 1, 'spades')) return m('5+ spades, weak', { len: { spades: 5 } });
      if (b && b.level === 2) return m(`To play: 5+ ${b.strain}, weak`, { len: { [b.strain]: 5 } });
      if (pass) return m('Passes: weak, nothing more to show');
      return null;
    }
    if (mine.level === 1 && (mine.strain === 'hearts' || mine.strain === 'spades')) {
      const M = mine.strain;
      if (b && b.strain === M && b.level === 4) return m('Game', {});
      if (same(b, 3, M)) return m(`Invites game: 9–10 HCP`, { hcp: [9, 10] });
      if (same(b, 4, 'spades') || same(b, 3, 'spades') || same(b, 2, 'spades'))
        return m(`Raises spades: 4+ spades (2♠ 8–10, 3♠ 11–12, 4♠ 13+)`, { len: { spades: 4 } });
      if (same(b, 3, 'notrump')) return m('Game in notrump: enough combined values', {});
      if (same(b, 2, 'notrump')) return m('Invites 3NT: 11–12 HCP', { hcp: [11, 12] });
      if (same(b, 1, 'notrump')) return m('8–10 HCP, no spade fit', { hcp: [8, 10] });
      if (b && b.level === 2 && b.strain === M) return m(`5+ ${M}, 8–10 HCP: to play`, { hcp: [8, 10], len: { [M]: 5 } });
      if (pass) return m('No game opposite partner\'s range');
      return null;
    }
    if (same(b, 3, 'notrump')) return m('Game: 11+ HCP', { hcp: [11, MAX] });
    if (pass) return m('No game');
    return null;
  }
  if (b && b.level >= 3 && v.openerSeat === v.seat && v.myBids.length === 2 && P && v.sb?.by === v.partner && (same(P, 2, 'notrump') || P.level === 3) &&
      (same(b, 3, 'notrump') || (b.level === 4 && b.strain === P.strain)))
    return m('Accepts the invitation: the top of the range');
  return pass ? m('Nothing more to show') : null;
}
