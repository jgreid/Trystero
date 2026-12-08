// Partnership status for the rule-based bots (ROADMAP 5): what a seat in a
// fixed-partnership, per-seat-bid game (Spades) can read off the table about
// its own team's contract and the opponents'. Pure functions of the hand and
// the trick tally; nothing here branches on a game id — a game qualifies by
// declaring `partnerships` and numeric per-seat bids, and the contract rule
// is the standard one (`spadesTeamOutcome` in modules/scoring.ts): a nil
// bidder's tricks never make the contract, they only add bags.

import type { HandState, SeatIndex } from '../core/types.js';
import { partnerOf } from '../core/types.js';

export interface PartnershipStatus {
  /** Our team's contract (the sum of its positive bids) and the tricks that count toward it. */
  readonly contractBid: number;
  readonly contractTricks: number;
  /** The contract is made: every further trick is a bag. */
  readonly made: boolean;
  /** Partner bid nil and has not taken a trick yet: their nil is still alive and worth covering. */
  readonly partnerNilAlive: boolean;
  /**
   * An opponent bid nil and has not taken a trick yet: the seat, worth
   * setting (a made nil is 100 to them, a blind one 200). Null otherwise.
   */
  readonly opponentNilAlive: SeatIndex | null;
  /** The opponents' contract, the same way. */
  readonly opponentsBid: number;
  readonly opponentsTricks: number;
  readonly opponentsMade: boolean;
  /** Tricks still to be decided, this one included. */
  readonly remainingTricks: number;
  /**
   * Taking tricks still matters against the opponents: they have not made
   * their contract yet and still could. False once they have made it, or
   * once they cannot (already set).
   */
  readonly contestOpponents: boolean;
}

/**
 * The status for `seat`, or null when the game has no numeric per-seat bids
 * (an auction game like Bridge, or a game with no bidding at all).
 */
export function partnershipStatus(
  state: HandState,
  seat: SeatIndex,
  tricksWon: readonly number[],
): PartnershipStatus | null {
  const partner = partnerOf(seat);
  const ownBids = [state.bids[seat], state.bids[partner]];
  if (ownBids.some((b) => b === null || b === undefined)) return null;
  const left = ((seat + 1) % 4) as SeatIndex;
  const right = ((seat + 3) % 4) as SeatIndex;
  const oppBids = [state.bids[left], state.bids[right]];
  if (oppBids.some((b) => b === null || b === undefined)) return null;

  const contract = (a: SeatIndex, b: SeatIndex): { bid: number; tricks: number } => {
    let bid = 0;
    let tricks = 0;
    for (const s of [a, b]) {
      const sb = state.bids[s] ?? 0;
      if (sb > 0) {
        bid += sb;
        tricks += tricksWon[s] ?? 0;
      }
    }
    return { bid, tricks };
  };
  const ours = contract(seat, partner);
  const theirs = contract(left, right);
  const remainingTricks = (state.hands[seat] ?? []).length;
  const opponentsMade = theirs.bid > 0 && theirs.tricks >= theirs.bid;
  const contestOpponents = !opponentsMade && theirs.bid - theirs.tricks <= remainingTricks;
  return {
    contractBid: ours.bid,
    contractTricks: ours.tricks,
    made: ours.bid > 0 && ours.tricks >= ours.bid,
    partnerNilAlive: state.bids[partner] === 0 && (tricksWon[partner] ?? 0) === 0,
    opponentNilAlive:
      [left, right].find((s) => state.bids[s] === 0 && (tricksWon[s] ?? 0) === 0 && (state.hands[s]?.length ?? 1) > 0) ?? null,
    opponentsBid: theirs.bid,
    opponentsTricks: theirs.tricks,
    opponentsMade,
    remainingTricks,
    contestOpponents,
  };
}
