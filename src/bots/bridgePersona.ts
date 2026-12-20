// Bridge playing-style personas.
//
// The strength tiers (Random … Strategist) decide HOW WELL a bot searches; a
// persona decides its STYLE within that strength — the way real players are
// "aggressive," "sound," "tricky." A persona is a small bag of dials the bidder
// and the opening-lead engine read; the default (`STANDARD_PERSONA`, all dials
// neutral) reproduces the tuned baseline exactly, so a bot with no persona plays
// as before. Aggression is expressed as a "shade": a signed number of points
// shaved off a threshold (positive = act on lighter values), so one dial moves a
// whole family of decisions coherently instead of hand-tuning dozens of numbers.

import type { BiddingAgreements, BiddingStyleId, SeatIndex } from '../core/types.js';

export type LeadStyle = 'standard' | 'active' | 'passive';

export interface BridgePersona {
  readonly id: BiddingStyleId;
  readonly name: string;
  /** Minimum HCP to open at the one level (13 = standard). */
  readonly openingHcpMin: number;
  /** Points shaved off game-going thresholds (+1 = bids game a point lighter). */
  readonly gameShade: number;
  /** Points shaved off slam-try thresholds. */
  readonly slamShade: number;
  /** Points shaved off overcall / takeout-double thresholds. */
  readonly competeShade: number;
  /** Preempting: +1 opens weak twos and jump overcalls on lighter or shorter suits, −1 wants a good suit. */
  readonly preemptShade: number;
  /** Counts losing tricks toward slam (shapely slams on fewer high cards), or high cards only. */
  readonly ltcSlams: boolean;
  /** Sacrifices: bids five over the opponents' game with a big fit at favourable vulnerability. */
  readonly sacrifices: boolean;
  /** Opening-lead disposition. */
  readonly leadStyle: LeadStyle;
}

/** The tuned baseline — every dial neutral, identical to the un-persona'd bidder: a balanced club player with sound values. */
export const STANDARD_PERSONA: BridgePersona = {
  id: 'standard',
  name: 'Standard',
  openingHcpMin: 13,
  gameShade: 0,
  slamShade: 0,
  competeShade: 0,
  preemptShade: 0,
  ltcSlams: true,
  sacrifices: false,
  leadStyle: 'standard',
};

/** Aggressive: light openers, thin games and slams, frisky competition, active leads. */
export const DASHER_PERSONA: BridgePersona = {
  id: 'dasher',
  name: 'Dasher',
  openingHcpMin: 12,
  gameShade: 1,
  slamShade: 1,
  competeShade: 1,
  preemptShade: 1,
  ltcSlams: true,
  sacrifices: true,
  leadStyle: 'active',
};

/** Conservative: sound openers, solid games only, quiet competition, passive leads. */
export const ANCHOR_PERSONA: BridgePersona = {
  id: 'anchor',
  name: 'Anchor',
  openingHcpMin: 13,
  gameShade: -1,
  slamShade: -1,
  competeShade: -1,
  preemptShade: -1,
  ltcSlams: false,
  sacrifices: false,
  leadStyle: 'passive',
};

export const BRIDGE_PERSONAS: Readonly<Record<string, BridgePersona>> = {
  standard: STANDARD_PERSONA,
  dasher: DASHER_PERSONA,
  anchor: ANCHOR_PERSONA,
};

/**
 * The persona `seat` bids with under `agreements` (`BiddingAgreements.styles`):
 * Standard when the table states no style for it. The bidder, the opening
 * lead and the explanations all read a seat's style here, so a bot bids what
 * the table is told it bids.
 */
export function personaAt(agreements: BiddingAgreements | undefined, seat: SeatIndex): BridgePersona {
  const id = agreements?.styles?.[seat];
  return id === undefined ? STANDARD_PERSONA : BRIDGE_PERSONAS[id] ?? STANDARD_PERSONA;
}
