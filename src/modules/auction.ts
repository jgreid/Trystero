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

// ─── Auctions where the last bid is the contract ────────────────────────────
//
// The auction games other than Bridge (Five Hundred, Pitch, Bid Whist,
// Pinochle, Rook) share three things: a pass puts a seat out, the turn goes
// round the seats still in, and the last bid made is the contract, played by
// the seat that made it with a partner who keeps their own hand.

type BidCall = Extract<Call, { kind: 'bid' }>;

/** Seats that have passed: where a pass is final, they are out of the auction. */
export function passedSeats(calls: readonly SeatedCall[]): ReadonlySet<SeatIndex> {
  return new Set(calls.filter((c) => c.call.kind === 'pass').map((c) => c.seat));
}

/** The next seat clockwise that has not passed (the next seat when all four have: the auction is over). */
export function nextCallerStillIn(phase: AuctionPhase): SeatIndex {
  const last = phase.calls[phase.calls.length - 1];
  const from = last ? last.seat : (((phase.toCall + 3) % 4) as SeatIndex);
  const out = passedSeats(phase.calls);
  for (let k = 1; k <= 4; k++) {
    const s = ((from + k) % 4) as SeatIndex;
    if (!out.has(s)) return s;
  }
  return ((from + 1) % 4) as SeatIndex;
}

/** The last bid as the contract of the seat that made it; `extra` adds what the game's own bids carry. */
export function lastBidContract(
  calls: readonly SeatedCall[],
  partnerships: Partnerships,
  extra?: (bid: BidCall) => Partial<Contract>,
): Contract | null {
  for (let i = calls.length - 1; i >= 0; i--) {
    const c = calls[i]!;
    if (c.call.kind !== 'bid') continue;
    const pair = partnerships[teamOf(partnerships, c.seat)];
    const partner = pair[0] === c.seat ? pair[1] : pair[0];
    return { level: c.call.level, strain: c.call.strain, doubling: 'none', declarer: c.seat, dummy: partner, noDummy: true, ...extra?.(c.call) };
  }
  return null;
}

/**
 * An auction in points (Pinochle, Rook): pass, or a number from `min` to
 * `max` in steps of `step` above the standing bid. A pass is final, and when
 * the other three pass the dealer has the bid at `min` (there is no redeal:
 * `applyMove` has no PRNG). A bid is a number only: its winner names trumps.
 * It ends when three have passed after a bid, and with `endsAtMax` at the
 * top bid as well, since nothing can be bid over it.
 */
export function pointsAuction({
  min,
  step,
  max,
  endsAtMax = false,
}: {
  readonly min: number;
  readonly step: number;
  readonly max: number;
  readonly endsAtMax?: boolean;
}): Pick<AuctionProtocol, 'firstCaller' | 'isLegalCall' | 'isComplete' | 'deriveContract' | 'calls' | 'nextCaller' | 'bidLabel' | 'contractTricks'> {
  const dealerStuck = (phase: AuctionPhase): boolean => phase.standingBid === null && passedSeats(phase.calls).size === 3;
  return {
    firstCaller: ({ dealer }) => ((dealer + 1) % 4) as SeatIndex,
    isLegalCall: (phase, call) => {
      if (passedSeats(phase.calls).has(phase.toCall)) return false;
      switch (call.kind) {
        case 'pass':
          return !dealerStuck(phase);
        case 'bid': {
          if (call.strain !== 'notrump' || !Number.isInteger(call.level) || call.level % step !== 0) return false;
          if (call.level < min || call.level > max) return false;
          if (dealerStuck(phase)) return call.level === min;
          return call.level > (phase.standingBid?.level ?? 0);
        }
        case 'double':
        case 'redouble':
          return false;
      }
    },
    isComplete: (phase) =>
      phase.standingBid !== null && (passedSeats(phase.calls).size >= 3 || (endsAtMax && phase.standingBid.level >= max)),
    deriveContract: (calls, partnerships) => lastBidContract(calls, partnerships, () => ({ trumpToName: true })),
    calls: [{ kind: 'pass' }, ...Array.from({ length: (max - min) / step + 1 }, (_, i): Call => ({ kind: 'bid', level: min + i * step, strain: 'notrump' }))],
    nextCaller: nextCallerStillIn,
    bidLabel: (call) => String(call.level),
    // The bid is counted in points, not in tricks.
    contractTricks: (c) => ({ need: c.level, of: c.level }),
  };
}
