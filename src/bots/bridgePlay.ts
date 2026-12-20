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
import { auctionConstraints, drawLayout, drawRebidLayout, isSpot, playLikelihood, playedBySeat, signalsHigh } from './bridgeInference.js';
import { plainBridgeBidder } from './bridgeBidder.js';
import { computeTableMemory } from '../modules/memory.js';
import { chooseBridgeLead } from './bridgeLead.js';
import { chooseDeclarerLead, chooseDeclarerFollow } from './bridgeDeclarer.js';
import { personaAt, type LeadStyle } from './bridgePersona.js';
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
  /** Persona opening-lead disposition for the defensive-lead heuristic; absent, the style the table states for the seat. */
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
  /**
   * Re-bid check (bridgeInference.ts drawRebidLayout): of up to this many
   * range-fitting layouts, keep the one the bidder would most nearly have bid
   * the same way. 0 / omitted = ranges only.
   */
  readonly rebidAttempts?: number;
  /** Weight each layout by what the play so far says (restricted choice, defenders' signals). */
  readonly playInference?: boolean;
  /** As a defender, signal with free spot cards (attitude on partner's lead, count on declarer's). */
  readonly signals?: boolean;
  /**
   * A trick in hand. Following to a trick the other side is
   * winning, a card that takes it for certain (no layout drawn gives a later
   * opponent a card to beat it) is preferred to any card that was optimal in
   * at most this share more layouts. Double dummy sees no hurry to take a trick
   * it can take later, because it knows where every card is; at the table the
   * trick ducked is often the trick lost. Omitted = no preference; 0 = only
   * between cards optimal equally often.
   */
  readonly sureTrickSlack?: number;
  /** As `sureTrickSlack`, for a card led that no opponent can beat in any layout drawn. */
  readonly sureLeadSlack?: number;
}

/**
 * Layouts a decision under `BotContext.deterministic` (the daily field, the
 * Teams other table, the bench gate): those run without a clock, many tables
 * at a time, and must play the same cards on every device.
 */
export const DETERMINISTIC_PIMC_WORLDS = 20;

/**
 * Interactive default: up to 60 layouts inside half a second. Sixty rather
 * than twenty gives away 0.17 ± 0.12 fewer tricks a board against double
 * dummy (360 boards, bench/bridge-play-audit.ts; lab/bot-experiments.md); the
 * time budget stops the count early on a slow device or a crowded first trick.
 */
export const DEFAULT_PIMC_CONFIG: PimcConfig = {
  maxWorlds: 60,
  ddMaxCards: 7,
  ddsMaxCards: 13,
  nodeCap: 600_000,
  timeBudgetMs: 500,
  auctionDraws: 4,
  auctionRepairs: 300,
  rebidAttempts: 40,
  playInference: true,
  signals: true,
  sureTrickSlack: 0.3,
};

export interface PimcCandidate {
  readonly cardId: string;
  readonly suit: string;
  readonly rank: number;
  /** Worlds in which this move was double-dummy optimal. */
  readonly votes: number;
  /** Mean double-dummy tricks for our side over the layouts in which this card was optimal. */
  readonly meanValue: number;
}

export interface PimcResult {
  readonly card: Card;
  readonly candidates: readonly PimcCandidate[];
  /** True when the double-dummy search drove the choice; false when it fell back. */
  readonly usedSearch: boolean;
  /** Layouts solved for this decision (fewer than `maxWorlds` when the time budget ran out). */
  readonly worlds: number;
  /** True when the layouts were solved by DDS, false for the in-house solver or no search. */
  readonly usedDds: boolean;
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
    return { card: legal[0]!, candidates: [], usedSearch: false, worlds: 0, usedDds: false };
  }

  const myCards = state.hands[seat] ?? [];
  // No-Trump contracts ARE solved exactly (trumpSuit is null → NO_TRUMP in the
  // solver); only the hand-size cap gates the exact solve.
  const trumpSuit = trumpStandardSuit(state);
  // DDS solves any hand size fast; the in-house solver only the endgame.
  const useDds = config.useDds !== false && ddsReady() && myCards.length <= (config.ddsMaxCards ?? 13);
  // Above the size cap a full solve is too slow — use the heuristic instead.
  if (!useDds && myCards.length > config.ddMaxCards) {
    return { card: heuristicCard(ctx, legal, config.leadStyle ?? personaAt(ctx.agreements, ctx.seat).leadStyle), candidates: [], usedSearch: false, worlds: 0, usedDds: false };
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
  const rebids = config.rebidAttempts ?? 0;
  const inference = config.playInference === true && state.contract != null;
  const played = constraints.length > 0 || inference ? playedBySeat(state) : [];

  const votes = new Map<number, number>();
  const valueSum = new Map<number, number>();
  // Per legal card: was there a layout in which a later opponent could beat it?
  const beatable = new Set<string>();
  const trumpNow = state.trump.suit;
  const playsNow = state.phase.trick.plays;
  const ledSuit = playsNow[0]?.card.suit ?? null;
  const side = (s: SeatIndex): number => s % 2;
  const laterOpponents = SEATS.filter((s) => side(s) !== side(seat) && !playsNow.some((p) => p.seat === s));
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
    const world = rebids > 0 && constraints.length > 0
      ? drawRebidLayout(def, state, seat, rng, constraints, played, hidden, { draws, repairs, attempts: rebids, bidder: plainBridgeBidder, agreements: ctx.agreements })
      : drawLayout(def, state, seat, rng, constraints, played, draws, hidden, repairs);
    if (!world) continue;
    const weight = inference ? playLikelihood(state, world, played, hidden) : 1;
    const trick = world.phase.kind === 'playing' ? world.phase.trick.plays : [];
    const pos = ddPositionFromCards(world.hands, trumpSuit, trick, seat);
    if (config.sureTrickSlack !== undefined || config.sureLeadSlack !== undefined) {
      for (const c of legal) {
        if (beatable.has(c.id)) continue;
        const led = ledSuit ?? c.suit;
        for (const o of laterOpponents) {
          const theirs = world.hands[o] ?? [];
          const follow = theirs.filter((x) => x.suit === led);
          const playable = follow.length > 0 ? follow : theirs;
          if (playable.some((x) => (x.suit === c.suit && x.rank > c.rank) || (x.suit === trumpNow && c.suit !== trumpNow))) {
            beatable.add(c.id);
            break;
          }
        }
      }
    }
    // Guard the solve PER WORLD: one layout blowing its node budget skips just
    // that sample, rather than aborting every remaining world and starving the
    // vote. Votes already tallied are unaffected; the votes.size===0 fallback
    // below still covers the (rare) case where every world overflowed.
    try {
      const { value, best } = useDds ? ddsBestMoves(pos) : ddBestMoves(pos, config.nodeCap);
      for (const enc of best) {
        votes.set(enc, (votes.get(enc) ?? 0) + weight);
        valueSum.set(enc, (valueSum.get(enc) ?? 0) + weight * value);
      }
    } catch (err) {
      if (err instanceof DDBudgetError) continue;
      throw err;
    }
    worldsRun++;
  }

  if (votes.size === 0) {
    return { card: heuristicCard(ctx, legal, config.leadStyle ?? personaAt(ctx.agreements, ctx.seat).leadStyle), candidates: [], usedSearch: false, worlds: 0, usedDds: false };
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
  // Most often optimal, then the higher mean, then the cheaper card.
  const EPS = 1e-9;
  candidates.sort((a, b) => b.votes - a.votes || b.meanValue - a.meanValue || a.rank - b.rank);

  let chosenId = candidates[0]!.cardId;
  const slack = playsNow.length > 0 ? config.sureTrickSlack : config.sureLeadSlack;
  if (slack !== undefined) {
    // The card holding the trick so far, and whose it is.
    let holder = playsNow[0];
    for (const p of playsNow) {
      const w = holder!.card;
      if ((p.card.suit === w.suit && p.card.rank > w.rank) || (p.card.suit === trumpNow && w.suit !== trumpNow)) holder = p;
    }
    const oursAlready = holder !== undefined && side(holder.seat) === side(seat);
    if (!oursAlready) {
      const takes = (c: PimcCandidate): boolean => {
        if (beatable.has(c.cardId)) return false;
        if (!holder) return true; // a lead nobody can beat
        const w = holder.card;
        return (c.suit === w.suit && c.rank > w.rank) || (c.suit === trumpNow && w.suit !== trumpNow);
      };
      // Optimal in at least (1 - slack) of the layouts the most-voted card was.
      const best = candidates[0]!;
      const close = (c: PimcCandidate): boolean => c.votes >= best.votes * (1 - slack) - EPS;
      const sure = candidates.filter((c) => close(c) && takes(c));
      // The best of them on average; between equals, the cheapest.
      if (sure.length > 0 && !takes(candidates[0]!)) chosenId = sure[0]!.cardId;
    }
  }
  let chosen = legal.find((c) => c.id === chosenId) ?? legal[0]!;
  if (config.signals) chosen = signalCard(ctx, legal, candidates, chosen) ?? chosen;
  return { card: chosen, candidates, usedSearch: true, worlds: worldsRun, usedDds: useDds };
}

/** Plain card chooser (no reasoning) for use as a BotStrategy.chooseCard. */
export function pimcChooseCard(ctx: BotContext, config: PimcConfig = DEFAULT_PIMC_CONFIG): Card {
  return pimcAnalyze(ctx, config).card;
}

/**
 * A defender's signal (bridgeInference.ts DEFENCE_SIGNALS): following suit,
 * not trying to win, and the first time this seat follows in this suit, play
 * the highest free spot card to encourage / show an even number, else the
 * lowest. "Free" = a card the search found optimal in at least 90 % of the
 * weight the best card got, or one double-dummy equal to such a card (all
 * ranks between are gone or mine). Null = no signal to give.
 */
function signalCard(ctx: BotContext, legal: readonly Card[], candidates: readonly PimcCandidate[], chosen: Card): Card | null {
  const { state, seat } = ctx;
  const contract = state.contract;
  if (!contract || state.phase.kind !== 'playing') return null;
  if (seat === contract.declarer || seat === contract.dummy) return null;
  const plays = state.phase.trick.plays;
  const lead = plays[0];
  if (!lead || chosen.suit !== lead.card.suit || !isSpot(chosen)) return null;
  // Only the first follow in a suit signals.
  const followedBefore = state.completedTricks.some((t) => t.plays[0]!.seat !== seat && t.plays[0]!.card.suit === lead.card.suit && t.plays.some((p) => p.seat === seat && p.card.suit === lead.card.suit));
  if (followedBefore) return null;
  const myLead = (state.hands[seat] ?? []).filter((c) => c.suit === lead.card.suit);
  // Not trying to win: the chosen card does not beat the card winning the trick.
  const trump = state.trump.suit;
  let winning = lead.card;
  for (const p of plays) if ((p.card.suit === winning.suit && p.card.rank > winning.rank) || (p.card.suit === trump && winning.suit !== trump)) winning = p.card;
  if (chosen.suit === winning.suit && chosen.rank > winning.rank) return null;
  const top = candidates[0]!.votes;
  const freeIds = new Set(candidates.filter((c) => c.votes >= 0.9 * top).map((c) => c.cardId));
  const gone = new Set<number>();
  for (const t of state.completedTricks) for (const p of t.plays) if (p.card.suit === lead.card.suit) gone.add(p.card.rank);
  for (const p of plays) if (p.card.suit === lead.card.suit) gone.add(p.card.rank);
  const mine = new Set(myLead.map((c) => c.rank));
  const equal = (a: number, b: number): boolean => {
    for (let r = Math.min(a, b) + 1; r < Math.max(a, b); r++) if (!gone.has(r) && !mine.has(r)) return false;
    return true;
  };
  const free = legal.filter((c) => c.suit === lead.card.suit && isSpot(c) && !(c.rank > winning.rank && c.suit === winning.suit) &&
    (freeIds.has(c.id) || [...freeIds].some((id) => { const f = legal.find((x) => x.id === id); return f != null && f.suit === c.suit && equal(f.rank, c.rank); })));
  if (free.length < 2) return null;
  const high = signalsHigh(myLead, lead.seat, seat, [contract.declarer, contract.dummy]);
  return free.reduce((a, b) => (high ? (b.rank > a.rank ? b : a) : (b.rank < a.rank ? b : a)));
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
