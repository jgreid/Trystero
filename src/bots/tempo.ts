// Tempo, the third temperament dial: on lead, does a seat force the play or
// sit back and let the others commit?
//
// A forcing lead is one of two things, read from the def and the cards played:
//
//   - a trump, where the hand has a trump suit: it draws the others' trumps;
//   - in a point-avoidance game, a card of the suit the heaviest penalty card
//     still out belongs to, ranked under it: it flushes that card (a low spade
//     while the queen is out in Hearts).
//
// Every other lead is a waiting one. Tempo never judges a card: the search
// (bots/forecaster.ts) values the leads, and tempo only chooses among those
// the play-outs cannot tell from the best one. A seat following to a trick has
// no tempo to choose.

import type { Card, GameDef, HandState, SeatIndex } from '../core/types.js';
import { rankingOf } from '../core/types.js';
import { buildDeck } from '../modules/deck.js';
import { avoidancePenalty } from './tactician.js';

/**
 * How far below the best lead, in standard errors of its paired play-outs, a
 * lead may read and still be chosen by a seat at full tempo (±1). Half an
 * error is the same band the search will not leave the standard play inside.
 */
export const TEMPO_Z = 0.5;

/** Is `card`, led now by `seat`, a forcing lead? False when the seat is not on lead. */
export function forcingLead(def: GameDef, state: HandState, seat: SeatIndex, card: Card): boolean {
  if (state.phase.kind !== 'playing' || state.phase.trick.plays.length > 0) return false;
  const trump = state.trump.suit;
  const ranking = rankingOf(def, state);
  if (trump !== null) return ranking.effectiveSuit(card, trump) === trump;
  if (def.botHints.tacticianStyle !== 'pointAvoidance') return false;
  // The heaviest penalty card still in another hand, if one stands out.
  const penalty = avoidancePenalty(def, state);
  const gone = new Set<string>();
  for (const t of state.completedTricks) for (const p of t.plays) gone.add(p.card.id);
  for (const c of state.hands[seat] ?? []) gone.add(c.id);
  let danger: Card | null = null;
  for (const c of buildDeck(def.deck)) {
    if (gone.has(c.id)) continue;
    const cost = penalty(c);
    if (cost > 1 && (danger === null || cost > penalty(danger))) danger = c;
  }
  return danger !== null && card.suit === danger.suit && ranking.rankValue(card, null) < ranking.rankValue(danger, null);
}

/** One lead as the search read it: its mean paired gain over the standard play and that gain's standard error. */
export interface LeadReading {
  readonly card: Card;
  readonly mean: number;
  readonly se: number;
}

/**
 * The lead a seat of this `tempo` makes: `best` (the search's own choice)
 * unless it is the wrong kind for the seat and a lead of the right kind reads
 * within the band of it. Tempo +1 wants a forcing lead, −1 a waiting one.
 */
export function tempoLead(def: GameDef, state: HandState, seat: SeatIndex, tempo: number, best: LeadReading, readings: readonly LeadReading[]): Card {
  if (tempo === 0 || state.phase.kind !== 'playing' || state.phase.trick.plays.length > 0) return best.card;
  const wantForcing = tempo > 0;
  if (forcingLead(def, state, seat, best.card) === wantForcing) return best.card;
  const band = TEMPO_Z * Math.min(1, Math.abs(tempo));
  let pick: LeadReading | null = null;
  for (const r of readings) {
    if (r.card.id === best.card.id || forcingLead(def, state, seat, r.card) !== wantForcing) continue;
    if (r.mean < best.mean - band * Math.max(r.se, best.se)) continue;
    if (pick === null || r.mean > pick.mean) pick = r;
  }
  return pick ? pick.card : best.card;
}
