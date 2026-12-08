// Sloppy Seconds Tactician: one trick of lookahead, then a "standings
// potential" (balance pass, 2026-12-05).
//
// The per-card heuristic in `modules/ssScoring.ts` (lead low, win only when
// two seats are ahead in the suit, …) barely beat Random: in the Lab a Random
// seat and a Tactician seat each took 22 % of hands against three Tacticians,
// and online tables fill empty seats with the Tactician. Second place is a
// question about everyone's piles at the END of the hand, and the heuristic
// never asks it. This bot does, cheaply:
//
//   1. sample `worlds` deals of the unseen cards (`determinize`);
//   2. for each legal card, play it and finish the CURRENT trick with the old
//      heuristic for the seats still to play;
//   3. score the result by its potential: deal the cards still out to random
//      seats in chunks of `chunk` (about what one trick carries of a suit),
//      `draws` times, and average this seat's second-place credit minus the
//      other seats' mean, with the 5-point floor applied.
//
// Chunks of 3 beat chunks of 1 (single cards spread points too evenly, so
// every seat looks like it will tie into second) — the full sweep is in
// lab/bot-experiments.md. About 3 ms a decision.
//
// The Forecaster still plays its rollouts with the old heuristic
// (`tacticianPlayoutCard`): nesting this search inside every rollout step
// would cost seconds a card.

import { rankingOf } from '../core/types.js';
import type { Card, GameDef, HandState, PRNG, SeatIndex } from '../core/types.js';
import { SEATS, cardPoints } from '../core/types.js';
import { applyMove } from '../core/engine.js';
import { determinize } from '../modules/determinize.js';
import { computeTableMemory } from '../modules/memory.js';
import { mulberry32 } from '../modules/prng.js';
import { argByScore, ssFollowScore, ssLeadScore } from '../modules/ssScoring.js';
import { SS_BLANK_SCORES_NOTHING } from '../modules/scoring.js';

export interface SsLookaheadConfig {
  readonly worlds: number;
  readonly draws: number;
  readonly chunk: number;
}

export const SS_LOOKAHEAD: SsLookaheadConfig = { worlds: 20, draws: 8, chunk: 3 };

const HAND_FLOOR = 5;
const SUIT_INDEX: Readonly<Record<string, number>> = { clubs: 0, diamonds: 1, hearts: 2, spades: 3 };

/** The pre-2026-12-05 Tactician card: the `ssScoring` heuristic, argmax. */
export function ssHeuristicCard(def: GameDef, state: HandState, seat: SeatIndex): Card {
  const legal = def.legalMoves(state, seat);
  if (legal.length === 1) return legal[0]!;
  const mem = computeTableMemory(state, rankingOf(def, state));
  const trick = state.phase.kind === 'playing' ? state.phase.trick : null;
  const leading = trick === null || trick.plays.length === 0 || trick.leadSuit === null;
  const ctx = { state, seat, trumpSuit: state.trump.suit, mem };
  return argByScore(legal, leading ? (c) => ssLeadScore(c, ctx) : (c) => ssFollowScore(c, ctx), 'max');
}

/**
 * Expected (this seat − the others' mean) hand score if every card not yet
 * won fell to random seats, `chunk` cards of a suit at a time.
 */
export function ssPotential(state: HandState, seat: SeatIndex, rng: PRNG, draws: number, chunk: number): number {
  const piles = [
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ];
  const out: number[][] = [[], [], [], []];
  for (const s of SEATS) {
    for (const c of state.wonCards[s] ?? []) piles[s]![SUIT_INDEX[c.suit]!]! += cardPoints(c.rank);
    for (const c of state.hands[s] ?? []) out[SUIT_INDEX[c.suit]!]!.push(cardPoints(c.rank));
  }
  if (state.phase.kind === 'playing') {
    for (const p of state.phase.trick.plays) out[SUIT_INDEX[p.card.suit]!]!.push(cardPoints(p.card.rank));
  }
  const blankStays = state.houseRules?.[SS_BLANK_SCORES_NOTHING] === true;
  let total = 0;
  const t = [0, 0, 0, 0];
  const score = [0, 0, 0, 0];
  for (let d = 0; d < draws; d++) {
    score.fill(0);
    for (let u = 0; u < 4; u++) {
      for (let s = 0; s < 4; s++) t[s] = piles[s]![u]!;
      const cards = out[u]!;
      for (let i = 0; i < cards.length; i += chunk) {
        const w = Math.floor(rng.next() * 4);
        const end = Math.min(cards.length, i + chunk);
        for (let j = i; j < end; j++) t[w]! += cards[j]!;
      }
      // Second-highest DISTINCT total; every seat on it credits it.
      let first = -1;
      let second = -1;
      for (let s = 0; s < 4; s++) {
        const v = t[s]!;
        if (v > first) {
          second = first;
          first = v;
        } else if (v < first && v > second) second = v;
      }
      if (second < 0) continue;
      for (let s = 0; s < 4; s++) if (t[s] === second) score[s]! += second;
    }
    for (let s = 0; s < 4; s++) if (score[s]! < HAND_FLOOR && (score[s]! > 0 || !blankStays)) score[s] = HAND_FLOOR;
    const others = (score[0]! + score[1]! + score[2]! + score[3]! - score[seat]!) / 3;
    total += score[seat]! - others;
  }
  return total / draws;
}

/** The Sloppy Seconds Tactician's card. `rng` samples the worlds; the potential uses a fixed stream (common random numbers). */
export function ssLookaheadCard(
  def: GameDef,
  state: HandState,
  seat: SeatIndex,
  rng: PRNG,
  config: SsLookaheadConfig = SS_LOOKAHEAD,
): Card {
  const legal = def.legalMoves(state, seat);
  if (legal.length === 0) throw new Error('ssLookahead: no legal moves');
  if (legal.length === 1) return legal[0]!;
  const worlds: HandState[] = [];
  for (let i = 0; i < config.worlds; i++) {
    try {
      worlds.push(determinize(def, state, seat, rng));
    } catch {
      // An infeasible sample: skip it.
    }
  }
  if (worlds.length === 0) return ssHeuristicCard(def, state, seat);
  let best = legal[0]!;
  let bestValue = -Infinity;
  for (const card of legal) {
    // The same potential stream for every candidate, so two cards are compared on the same futures.
    const evalRng = mulberry32(0x55a1);
    let value = 0;
    for (const world of worlds) {
      let s = applyMove(def, world, { kind: 'play', seat, card });
      // Finish this trick (at most three more plays) with the heuristic.
      while (s.phase.kind === 'playing' && s.phase.trick.plays.length > 0) {
        const p = s.phase.currentPlayer;
        s = applyMove(def, s, { kind: 'play', seat: p, card: ssHeuristicCard(def, s, p) });
      }
      value += ssPotential(s, seat, evalRng, config.draws, config.chunk);
    }
    if (value > bestValue) {
      bestValue = value;
      best = card;
    }
  }
  return best;
}
