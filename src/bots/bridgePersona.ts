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

export type LeadStyle = 'standard' | 'active' | 'passive';

export interface BridgePersona {
  readonly id: string;
  readonly name: string;
  readonly blurb: string;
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

/** The tuned baseline — every dial neutral, identical to the un-persona'd bidder. */
export const STANDARD_PERSONA: BridgePersona = {
  id: 'standard',
  name: 'Standard',
  blurb: 'A balanced club player: sound values, bids the games it should, leads normally.',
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
  blurb: 'Aggressive: opens light, preempts on anything, bids thin games and shapely slams, sacrifices, leads actively.',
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
  blurb: 'Conservative: sound preempts and overcalls, solid games only, slams on high cards alone, competes quietly, leads passively.',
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
