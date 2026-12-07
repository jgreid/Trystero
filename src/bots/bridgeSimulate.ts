// Bidding by simulation: the bidder's close decisions tested on sampled deals.
//
// GIB's Borel method (Ginsberg, JAIR 2001), which BBO's GIBBO (2025) made
// routine: before a final placement, deal the hidden hands many times so they
// fit the auction, score each candidate contract on every deal double dummy,
// and bid the one that wins the most IMPs. The rule bidder still decides
// everything else (what to open, how to describe a hand, conventions); the
// simulation only reviews the decisions that place the final contract:
//
//   - passing partner's partscore, or raising it to game;
//   - bidding a game, or the other game (3NT against four of a major or five
//     of a minor), or the small slam;
//   - bidding a slam, or signing off in game, or bidding the grand.
//
// Uncontested auctions only (with opponents bidding, the par contract can be
// a sacrifice the simulation would need their hands' tricks for), and never in
// the middle of a convention (partner's last call or mine alerted). Deals are
// drawn with the play's own sampler: ranges from the explanations, swap repair,
// then the re-bid check with the plain (non-simulating) bidder.

import type { BiddingAgreements, Call, Contract, GameDef, HandState, Level, Partnerships, PRNG, SeatIndex, StandardSuit, Strain } from '../core/types.js';
import { ddsDeclarerTricks, ddsReady } from '../modules/ddsSolver.js';
import { bridgeContractScore, impsFromDiff } from '../modules/scoring.js';
import { auctionConstraints, drawRebidLayout } from './bridgeInference.js';
import type { BotContext } from './types.js';

export interface SimCandidate {
  readonly level: Level;
  readonly strain: Strain;
  readonly declarer: SeatIndex;
  /** The call that reaches this contract now (a pass keeps the standing contract). */
  readonly call: Call;
}

export interface SimOptions {
  /** Sampled deals per decision. */
  readonly samples: number;
  /** The non-simulating bidder, for the re-bid check. */
  readonly plainBidder: (ctx: BotContext) => Call;
  readonly agreements?: BiddingAgreements | undefined;
  readonly partnerships: Partnerships;
}

const EMPTY: readonly (readonly never[])[] = [[], [], [], []];

/**
 * Mean IMPs of each candidate against candidates[0] over `samples` deals that
 * fit the auction, double dummy. Null when DDS is not loaded or no deal could
 * be drawn.
 */
export function simulateContracts(
  def: GameDef,
  state: HandState,
  seat: SeatIndex,
  rng: PRNG,
  candidates: readonly SimCandidate[],
  opts: SimOptions,
): number[] | null {
  if (!ddsReady() || state.phase.kind !== 'auction' || candidates.length < 2) return null;
  const calls = state.phase.calls;
  // The samplers read the auction from `auctionRecord`, as they do in the play.
  const view: HandState = { ...state, auctionRecord: calls };
  const hidden = ([0, 1, 2, 3] as SeatIndex[]).filter((s) => s !== seat);
  const constraints = auctionConstraints(view, hidden, opts.agreements, opts.partnerships);
  const vulOf = (s: SeatIndex): boolean => {
    const v = state.vulnerability;
    if (!v) return false;
    return s % 2 === 0 ? v.ns : v.ew;
  };
  const sums = candidates.map(() => 0);
  let n = 0;
  for (let i = 0; i < opts.samples; i++) {
    const world = drawRebidLayout(def, view, seat, rng, constraints, EMPTY, hidden, {
      draws: 4,
      repairs: 300,
      attempts: 20,
      bidder: opts.plainBidder,
      agreements: opts.agreements,
    });
    if (!world) continue;
    const scores = candidates.map((c) => {
      const trump: StandardSuit | null = c.strain === 'notrump' ? null : c.strain;
      const leader = ((c.declarer + 1) % 4) as SeatIndex;
      const tricks = ddsDeclarerTricks(world.hands, trump, leader);
      const contract: Contract = { level: c.level, strain: c.strain, doubling: 'none', declarer: c.declarer, dummy: ((c.declarer + 2) % 4) as SeatIndex };
      const out = bridgeContractScore(contract, tricks, vulOf(c.declarer));
      return out.side - out.defenders;
    });
    scores.forEach((sc, k) => {
      const diff = sc - scores[0]!;
      sums[k]! += Math.sign(diff) * impsFromDiff(diff);
    });
    n++;
  }
  return n === 0 ? null : sums.map((x) => x / n);
}
