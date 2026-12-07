// Bridge auction state machine (pure).
//
// The auction analogue of legalMoves: it validates calls against the running
// auction, decides when the auction has ended, and resolves the final contract
// — including the subtle "declarer = first member of the contract side to NAME
// the final strain" rule (NOT the player who made the final bid). The engine
// folds calls into the phase generically; everything Bridge-specific lives here
// and is wired into the GameDef's AuctionProtocol.
//
// Partnerships are passed in (rather than assumed) so the module is agnostic to
// the pairing; Bridge supplies CROSS_TABLE ([[0,2],[1,3]]).

import type {
  AuctionPhase,
  AuctionProtocol,
  Call,
  Contract,
  Doubling,
  HouseRules,
  Level,
  Partnerships,
  SeatedCall,
  SeatIndex,
  Strain,
} from '../core/types.js';
import { teamOf } from '../core/types.js';

/** Strain ordering, low → high: clubs < diamonds < hearts < spades < no-trump. */
export const STRAIN_ORDER: readonly Strain[] = ['clubs', 'diamonds', 'hearts', 'spades', 'notrump'];

/** A strain's position in `STRAIN_ORDER` (clubs 0 … no-trump 4). */
export const strainRank = (s: Strain): number => STRAIN_ORDER.indexOf(s);

/** Is bid (level,strain) strictly higher than the standing bid (or is there none)? */
function bidExceeds(
  level: number,
  strain: Strain,
  standing: AuctionPhase['standingBid'],
): boolean {
  if (standing === null) return true;
  if (level !== standing.level) return level > standing.level;
  return strainRank(strain) > strainRank(standing.strain);
}

/**
 * Is `call` legal given the auction so far? `callerSide` is the calling seat's
 * partnership (0|1). A bid must strictly exceed the standing bid; a double needs
 * an undoubled opponent standing bid; a redouble needs the caller's own side's
 * bid to be currently doubled; a pass is always legal.
 */
export function isLegalCall(
  phase: AuctionPhase,
  call: Call,
  callerSide: 0 | 1,
  partnerships: Partnerships,
): boolean {
  const sb = phase.standingBid;
  switch (call.kind) {
    case 'pass':
      return true;
    case 'bid':
      // Level spans every auction game (Five Hundred bids to 10); Bridge stops at 7.
      return call.level <= 7 && bidExceeds(call.level, call.strain, sb);
    case 'double':
      if (sb === null || phase.doubling !== 'none') return false;
      return teamOf(partnerships, sb.by) !== callerSide; // opponent's standing bid
    case 'redouble':
      if (sb === null || phase.doubling !== 'doubled') return false;
      return teamOf(partnerships, sb.by) === callerSide; // our side's bid was doubled
  }
}

/** Enumerate every legal call for the seat on turn (used by the bidder / UI). */
export function legalCalls(
  phase: AuctionPhase,
  callerSide: 0 | 1,
  partnerships: Partnerships,
): readonly Call[] {
  const out: Call[] = [{ kind: 'pass' }, { kind: 'double' }, { kind: 'redouble' }];
  for (let level = 1 as 1 | 2 | 3 | 4 | 5 | 6 | 7; level <= 7; level = ((level + 1) as 1 | 2 | 3 | 4 | 5 | 6 | 7)) {
    for (const strain of STRAIN_ORDER) out.push({ kind: 'bid', level, strain });
  }
  return out.filter((c) => isLegalCall(phase, c, callerSide, partnerships));
}

/**
 * Has the auction ended? It ends after three consecutive passes following any
 * bid (or double/redouble — the pass counter resets on every non-pass call), or
 * after four opening passes (a passed-out board with no contract).
 */
export function isAuctionComplete(phase: AuctionPhase): boolean {
  if (phase.standingBid === null) return phase.consecutivePasses >= 4;
  return phase.consecutivePasses >= 3;
}

/**
 * Resolve the final contract from the completed call history, or null if the
 * auction was passed out. Declarer is the FIRST member of the contract side to
 * have bid the final strain — re-scanned from the start, not the last bidder.
 */
export function deriveContract(calls: readonly SeatedCall[], partnerships: Partnerships): Contract | null {
  // The final bid is the last 'bid' call; everything after it is doubles/passes.
  let finalBid: { level: Level; strain: Strain; seat: SeatIndex; idx: number } | null = null;
  calls.forEach((c, idx) => {
    if (c.call.kind === 'bid') finalBid = { level: c.call.level, strain: c.call.strain, seat: c.seat, idx };
  });
  if (finalBid === null) return null; // passed out

  // `finalBid` is narrowed away by the closure above; re-read through a local.
  const fb: { level: Level; strain: Strain; seat: SeatIndex; idx: number } = finalBid;
  const contractSide = teamOf(partnerships, fb.seat);

  // Doubling state = the last double/redouble after the final bid (if any).
  let doubling: Doubling = 'none';
  for (let i = fb.idx + 1; i < calls.length; i++) {
    const k = calls[i]!.call.kind;
    if (k === 'double') doubling = 'doubled';
    else if (k === 'redouble') doubling = 'redoubled';
  }

  // Declarer = first seat of the contract side to have named this strain.
  let declarer: SeatIndex = fb.seat;
  for (const c of calls) {
    if (c.call.kind === 'bid' && c.call.strain === fb.strain && teamOf(partnerships, c.seat) === contractSide) {
      declarer = c.seat;
      break;
    }
  }
  const pair = partnerships[contractSide];
  const dummy: SeatIndex = pair[0] === declarer ? pair[1] : pair[0];

  return { level: fb.level, strain: fb.strain, doubling, declarer, dummy };
}

/** The opening caller is the dealer. */
export const firstCaller = ({ dealer }: { dealer: SeatIndex }): SeatIndex => dealer;

/**
 * The legal calls under a game's own protocol, in its display order: the
 * def's `calls` (Five Hundred) filtered through its `isLegalCall`, or Bridge's
 * set above re-checked against the protocol (the order the fixed-seed random
 * trajectories pin). What the UI picker, the text seat and the random bot read.
 */
export function protocolLegalCalls(
  auction: AuctionProtocol,
  phase: AuctionPhase,
  callerSide: 0 | 1,
  partnerships: Partnerships,
  houseRules?: HouseRules,
): readonly Call[] {
  const universe = auction.calls ?? legalCalls(phase, callerSide, partnerships);
  return universe.filter((c) => auction.isLegalCall(phase, c, callerSide, houseRules));
}
