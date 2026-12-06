// Strong Bridge card play — Perfect-Information Monte Carlo (PIMC) over a
// double-dummy solver, with a partnership-aware heuristic as the fast fallback.
//
// How a competent human plays a bridge hand: general principles early (draw
// trumps, develop suits, don't waste honours, never ruff your partner's winner)
// and exact calculation in the endgame. This bot mirrors that:
//
//   - Endgame (few cards left): sample many plausible full layouts consistent
//     with what this seat knows (the determinizer already seats the exposed
//     dummy as known and respects shown-out voids), solve each EXACTLY with the
//     double-dummy engine, and play the card that is optimal across the most
//     layouts. Perfect-information solves never overruff a partner, waste a
//     trump, or miss a finesse — so the blunders the rule-based bot makes
//     simply cannot occur here.
//   - Early/mid hand (a full double-dummy solve is too expensive): the
//     partnership-aware Tactician heuristic, which already follows the core
//     principles (and, critically, never overtakes its own partner).
//
// With DDS loaded (modules/ddsSolver.ts, the WebAssembly solver, ~1–20 ms a
// full deal) the search runs from the opening lead on: every decision samples
// layouts and solves them exactly, up to `ddsMaxCards` (13 = the whole hand).
// Until DDS has arrived, or if it failed to load, the in-house solver covers
// the endgame as below.
//
// The split is by hand size with a hard per-solve node budget, so play stays
// snappy and never hangs: if one sampled layout blows its budget we skip just
// that world and keep voting with the rest. The endgame is where precise
// trump/discard/finesse decisions — and the "dumping a trump on your own
// winner" blunders — actually bite, so solving it exactly is most of the gain.

import type { Card, HandState, SeatIndex, StandardSuit } from '../core/types.js';
import { isStandardSuit, SEATS } from '../core/types.js';
import { auctionConstraints, drawLayout, playedBySeat } from './bridgeInference.js';
import { computeTableMemory } from '../modules/memory.js';
import { chooseBridgeLead } from './bridgeLead.js';
import { chooseDeclarerLead, chooseDeclarerFollow } from './bridgeDeclarer.js';
import type { LeadStyle } from './bridgePersona.js';
import {
  DDBudgetError,
  ddBestMoves,
  ddPositionFromCards,
  decodeCard,
  encodeCard,
} from '../modules/doubleDummy.js';
import { ddsBestMoves, ddsReady } from '../modules/ddsSolver.js';
import type { BotContext } from './types.js';
import { trickMaximizeChoose } from './tactician.js';

export interface PimcConfig {
  /** Worlds (determinizations) to sample per decision. */
  readonly maxWorlds: number;
  /** Skip the in-house double-dummy search when this seat holds more than this many cards. */
  readonly ddMaxCards: number;
  /**
   * With DDS loaded, search when this seat holds at most this many cards
   * (13: every decision). Set `useDds: false` to keep the in-house solver.
   */
  readonly ddsMaxCards?: number;
  readonly useDds?: boolean;
  /** Per-solve node budget; a solve that exceeds it is abandoned (fallback). */
  readonly nodeCap: number;
  /**
   * Optional wall-clock budget in ms, checked between worlds. Omit for
   * deterministic runs (tests/bench) — then exactly `maxWorlds` are sampled.
   */
  readonly timeBudgetMs?: number;
  /** Persona opening-lead disposition for the defensive-lead heuristic. */
  readonly leadStyle?: LeadStyle;
  /**
   * Imagine only layouts that fit the auction (bridgeInference.ts): draw up to
   * this many layouts per world, keep the closest to every hidden seat's shown
   * HCP range and suit lengths, then repair it with up to `auctionRepairs`
   * card swaps between hidden hands. Omitted (or 0 repairs and 1 draw) = the
   * auction-blind sampler.
   */
  readonly auctionDraws?: number;
  readonly auctionRepairs?: number;
}

/** Interactive default: strong, and snappy (sub-second) on the endgame. */
export const DEFAULT_PIMC_CONFIG: PimcConfig = {
  maxWorlds: 20,
  ddMaxCards: 7,
  ddsMaxCards: 13,
  nodeCap: 600_000,
  timeBudgetMs: 500,
  auctionDraws: 4,
  auctionRepairs: 300,
};

export interface PimcCandidate {
  readonly cardId: string;
  readonly suit: string;
  readonly rank: number;
  /** Worlds in which this move was double-dummy optimal. */
  readonly votes: number;
  /** Mean double-dummy tricks for our side when this move leads the optimal set. */
  readonly meanValue: number;
}

export interface PimcResult {
  readonly card: Card;
  readonly candidates: readonly PimcCandidate[];
  /** True when the double-dummy search drove the choice; false when it fell back. */
  readonly usedSearch: boolean;
}

/** The partnership-aware rule-based fallback (never overtakes partner). */
function heuristicCard(ctx: BotContext, legal: readonly Card[], leadStyle: LeadStyle = 'standard'): Card {
  const { state, def, seat } = ctx;
  // Defensive leads (this seat on lead, not declarer/dummy) use the auction-aware
  // opening-lead rules rather than the generic trick-maximiser — the lead is
  // often the whole hand and the endgame solver can't undo a trick given away on
  // it. Declarer's leads and all follow-play stay on the trick-maximiser.
  const contract = state.contract;
  if (contract && def.partnerships && state.phase.kind === 'playing') {
    const onLead = state.phase.trick.plays.length === 0;
    const declarerSide = seat === contract.declarer || seat === contract.dummy;
    if (onLead && !declarerSide) {
      return chooseBridgeLead(state, seat, legal, def.partnerships, leadStyle);
    }
    if (onLead && declarerSide) {
      // Declarer/dummy on lead: draw trumps with control, else fall through.
      const declLead = chooseDeclarerLead(state, seat, legal, def.partnerships);
      if (declLead) return declLead;
    }
    if (!onLead && declarerSide) {
      // Declarer/dummy following a defensive lead: hold up a lone stopper (NT).
      const duck = chooseDeclarerFollow(state, seat, legal, def.partnerships);
      if (duck) return duck;
    }
  }
  const mem = computeTableMemory(state);
  return trickMaximizeChoose(state, seat, legal, mem, def.partnerships != null);
}

/**
 * Choose a card via PIMC double-dummy search, with reasoning data and a flag
 * for whether the search (vs the heuristic fallback) decided it.
 */
export function pimcAnalyze(ctx: BotContext, config: PimcConfig = DEFAULT_PIMC_CONFIG): PimcResult {
  const { state, def, seat, rng } = ctx;
  if (state.phase.kind !== 'playing') {
    throw new Error('pimc: called outside playing phase');
  }
  const legal = def.legalMoves(state, seat);
  if (legal.length === 0) throw new Error('pimc: no legal moves');
  if (legal.length === 1) {
    return { card: legal[0]!, candidates: [], usedSearch: false };
  }

  const myCards = state.hands[seat] ?? [];
  // No-Trump contracts ARE solved exactly (trumpSuit is null → NO_TRUMP in the
  // solver); only the hand-size cap gates the exact solve.
  const trumpSuit = trumpStandardSuit(state);
  // DDS solves any hand size fast; the in-house solver only the endgame.
  const useDds = config.useDds !== false && ddsReady() && myCards.length <= (config.ddsMaxCards ?? 13);
  // Above the size cap a full solve is too slow — use the heuristic instead.
  if (!useDds && myCards.length > config.ddMaxCards) {
    return { card: heuristicCard(ctx, legal, config.leadStyle), candidates: [], usedSearch: false };
  }

  // Map each legal card to its solver encoding; the double-dummy "best moves"
  // are representatives (lowest of an equivalence run) that are world-stable, so
  // we can tally votes by encoded id and map back to a concrete legal card.
  const byEncoded = new Map<number, Card>();
  for (const c of legal) byEncoded.set(encodeCard(c), c);

  // The auction's constraints on every hand this seat cannot see.
  const draws = Math.max(1, config.auctionDraws ?? 1);
  const repairs = config.auctionRepairs ?? 0;
  const hidden = hiddenSeats(ctx);
  const constraints = (draws > 1 || repairs > 0) && def.partnerships
    ? auctionConstraints(state, hidden, ctx.agreements, def.partnerships)
    : [];
  const played = constraints.length > 0 ? playedBySeat(state) : [];

  const votes = new Map<number, number>();
  const valueSum = new Map<number, number>();
  let worldsRun = 0;
  const start = config.timeBudgetMs !== undefined ? Date.now() : 0;

  for (let w = 0; w < config.maxWorlds; w++) {
    if (
      config.timeBudgetMs !== undefined &&
      worldsRun > 0 &&
      Date.now() - start >= config.timeBudgetMs
    ) {
      break;
    }
    const world = drawLayout(def, state, seat, rng, constraints, played, draws, hidden, repairs);
    if (!world) continue;
    const trick = world.phase.kind === 'playing' ? world.phase.trick.plays : [];
    const pos = ddPositionFromCards(world.hands, trumpSuit, trick, seat);
    // Guard the solve PER WORLD: one layout blowing its node budget skips just
    // that sample, rather than aborting every remaining world and starving the
    // vote. Votes already tallied are unaffected; the votes.size===0 fallback
    // below still covers the (rare) case where every world overflowed.
    try {
      const { value, best } = useDds ? ddsBestMoves(pos) : ddBestMoves(pos, config.nodeCap);
      for (const enc of best) {
        votes.set(enc, (votes.get(enc) ?? 0) + 1);
        valueSum.set(enc, (valueSum.get(enc) ?? 0) + value);
      }
    } catch (err) {
      if (err instanceof DDBudgetError) continue;
      throw err;
    }
    worldsRun++;
  }

  if (votes.size === 0) {
    return { card: heuristicCard(ctx, legal, config.leadStyle), candidates: [], usedSearch: false };
  }

  // Rank by votes (most-often-optimal); tie-break by higher mean DD value, then
  // by the cheaper card (lower rank) for natural "win as cheaply as possible".
  const candidates: PimcCandidate[] = [];
  for (const [enc, v] of votes) {
    const card = byEncoded.get(enc) ?? mapToLegal(enc, legal);
    if (!card) continue;
    candidates.push({
      cardId: card.id,
      suit: card.suit,
      rank: card.rank,
      votes: v,
      meanValue: (valueSum.get(enc) ?? 0) / v,
    });
  }
  candidates.sort((a, b) =>
    b.votes - a.votes ||
    b.meanValue - a.meanValue ||
    a.rank - b.rank,
  );

  const chosenId = candidates[0]!.cardId;
  const chosen = legal.find((c) => c.id === chosenId) ?? legal[0]!;
  return { card: chosen, candidates, usedSearch: true };
}

/** Plain card chooser (no reasoning) for use as a BotStrategy.chooseCard. */
export function pimcChooseCard(ctx: BotContext, config: PimcConfig = DEFAULT_PIMC_CONFIG): Card {
  return pimcAnalyze(ctx, config).card;
}

/** The seats whose hands `ctx.seat` cannot see (determinize resamples exactly these). */
function hiddenSeats(ctx: BotContext): SeatIndex[] {
  const { state, def, seat } = ctx;
  const controller = (s: SeatIndex): SeatIndex => (def.controllerForSeat ? def.controllerForSeat(state, s) : s);
  return SEATS.filter((s) =>
    s !== seat && s !== state.exposedSeat && !(state.exposedSeat != null && controller(s) === controller(seat)));
}

/** The contract trump as a standard suit (null for No-Trump or no contract). */
function trumpStandardSuit(state: HandState): StandardSuit | null {
  const s = state.trump.suit;
  return isStandardSuit(s) ? s : null;
}

/** Fallback id→card map when a representative isn't directly a legal card. */
function mapToLegal(enc: number, legal: readonly Card[]): Card | undefined {
  const { suit, rank } = decodeCard(enc);
  return legal.find((c) => c.suit === suit && c.rank === rank);
}
