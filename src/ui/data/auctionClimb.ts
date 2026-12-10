// The auction as a climb (the data deep dive, 2026-12-10): every call in
// order along the bottom, every bid a point whose height is how high it is,
// so a jump, a long fight and who pushed whom can be seen, which a grid of
// calls does not show. Pure layout here; `AuctionClimb.tsx` draws it.
//
// Height is the bid's level plus a fifth for each step of strain (♣ ♦ ♥ ♠
// NT), which is the bidding order of Bridge and Five Hundred. A game whose
// bids name no suit (Pinochle's points, Bid Whist's direction) climbs by
// level alone. Nothing here asks which game it is.

import type { SeatIndex, SeatedCall, Strain } from '../../core/types.js';
import { callLabel, type BidLabel, type CallLabel } from './auctionLedger.js';

const STRAIN_STEP: Readonly<Record<Strain, number>> = { clubs: 0, diamonds: 0.2, hearts: 0.4, spades: 0.6, notrump: 0.8 };

export interface ClimbCall {
  readonly seat: SeatIndex;
  readonly label: CallLabel;
  /** A bid's height; a double's is the bid it doubles; a pass has none. */
  readonly height: number | null;
}

export interface Climb {
  readonly calls: readonly ClimbCall[];
  /** The bid that stands, by index into `calls`; null before the first bid. */
  readonly standing: number | null;
  /** The chart's floor and ceiling, whole levels. */
  readonly lo: number;
  readonly hi: number;
  /** Levels to rule and label, when they are few enough to read (Bridge's seven; not Pinochle's points). */
  readonly rules: readonly number[];
}

export function auctionClimb(calls: readonly SeatedCall[], bidLabel?: BidLabel): Climb {
  let standing: number | null = null;
  let height: number | null = null;
  const out: ClimbCall[] = calls.map(({ seat, call }, i) => {
    const label = callLabel(call, bidLabel);
    if (call.kind === 'bid') {
      standing = i;
      height = call.level + STRAIN_STEP[call.strain];
      return { seat, label, height };
    }
    return { seat, label, height: call.kind === 'pass' ? null : height };
  });
  const heights = out.flatMap((c) => (c.height === null ? [] : [c.height]));
  const lo = heights.length > 0 ? Math.floor(Math.min(...heights)) : 0;
  const top = heights.length > 0 ? Math.max(...heights) : 1;
  // A level of headroom, and never a chart one level tall.
  const hi = Math.max(Math.floor(top) + 1, lo + 2);
  const span = hi - lo;
  const rules = span <= 8 ? Array.from({ length: span + 1 }, (_, k) => lo + k) : [];
  return { calls: out, standing, lo, hi, rules };
}
