// Bridge bidding systems: which agreements each partnership plays.
//
// A bidding system is a partnership agreement, public by the rules of the game
// (a convention card any opponent may read), so it is plain data that travels
// with the bots' context (`BotContext.agreements`) and with the auction
// explanations the UI shows (`describeCall` in bridgeExplain.ts). Nothing here
// is hidden information and nothing branches on a game id: a game opts in by
// having an auction, and a side with no agreement plays Standard American.
//
// Two systems exist:
//   • 'sa'          — Standard American as the bots have always bid it (default).
//   • 'forcingClub' — Jeff's "Forcing 1♣ (balanced club)": 1♣ is forcing and
//                     shows a balanced 12–16 (or 18–19), or 5+ clubs, or 4-4-1-4;
//                     1♦ in reply is the negative (0–7). Everything else (1NT
//                     15–17, strong 2♣, weak twos, Stayman, transfers,
//                     Blackwood, takeout doubles) is unchanged.

import type { BiddingAgreements, BiddingSystemId } from '../core/types.js';

export type BridgeSystemId = BiddingSystemId;
export type { BiddingAgreements };

/** The system `side` plays (Standard American when no agreements are given). */
export function systemOf(agreements: BiddingAgreements | undefined, side: 0 | 1): BridgeSystemId {
  return agreements?.systems[side] ?? 'sa';
}
