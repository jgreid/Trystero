// Bridge bidding systems as Settings shows them (names and one-line blurbs).
// Kept in the UI so the words load with the Settings chunk, not the first paint.

import type { BiddingSystemId } from '../../core/types.js';

export type BridgeSystemId = BiddingSystemId;

export interface BridgeSystemInfo {
  readonly id: BridgeSystemId;
  readonly name: string;
  readonly blurb: string;
}

export const BRIDGE_SYSTEMS: Readonly<Record<BridgeSystemId, BridgeSystemInfo>> = {
  sa: {
    id: 'sa',
    name: 'Standard American',
    blurb: 'Five-card majors, 1NT 15–17, strong 2♣, weak twos, Stayman, transfers, Blackwood.',
  },
  forcingClub: {
    id: 'forcingClub',
    name: 'Forcing 1♣ (balanced club)',
    blurb:
      'As Standard American, except 1♣ is forcing: balanced 12–16 (or 18–19), or 5+ clubs. ' +
      'Partner answers 1♦ with 0–7. 1♦ shows 5+ diamonds, or four in a 4-4-4-1.',
  },
};

