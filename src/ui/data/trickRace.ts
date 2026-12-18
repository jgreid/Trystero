// The hand as a race (the data deep dive, 2026-12-10): how many tricks each
// side had after each trick, against the number it needed, so the summary
// shows when the hand was decided and not only how it ended. In a game of
// penalty cards (Hearts, Black Maria) the race is in points taken instead,
// since tricks there mean nothing by themselves, and so it is where a contract
// is played for card points (`GameDef.pointRace`: Skat's 61). Public facts only: the
// completed tricks, the contract and the bids. Nothing here asks which game
// it is.

import type { Card, GameDef, HandState, SeatIndex } from '../../core/types.js';
import { contractTricks } from '../../core/types.js';
import { rankLabel, SUIT_SYM } from './cardLabels.js';
import { penaltyOf } from './penalties.js';

export interface RaceLine {
  readonly seats: readonly SeatIndex[];
  readonly mine: boolean;
  /** The running count after each trick (one entry a trick). */
  readonly counts: readonly number[];
  /** What this side needed, when the hand set it one (a contract, a bid); null otherwise. */
  readonly need: number | null;
  /** The trick (from 1) on which the count first reached `need`; null if it never did. */
  readonly reachedAt: number | null;
}

export interface TrickRace {
  readonly unit: 'tricks' | 'points';
  readonly lines: readonly RaceLine[];
  /** The top of the scale. */
  readonly max: number;
  /** Who won each trick and with what ("K♥"). */
  readonly tricks: readonly { readonly winner: SeatIndex; readonly mine: boolean; readonly card: string }[];
}

export function trickRace(def: GameDef, hand: HandState, viewerSeat: SeatIndex, seats: readonly SeatIndex[]): TrickRace | null {
  const done = hand.completedTricks;
  if (done.length === 0) return null;
  const contract = hand.contract ?? null;
  // A contract played for card points (Skat): the declarer against the rest, counted in points.
  const cardRace = contract !== null ? (def.pointRace?.(hand) ?? null) : null;
  const sides: readonly (readonly SeatIndex[])[] =
    cardRace && contract ? [[contract.declarer], seats.filter((s) => s !== contract.declarer)] : (def.partnerships ?? seats.map((s) => [s]));
  const sideOf = (s: SeatIndex): number => sides.findIndex((side) => side.includes(s));
  const mySide = sideOf(viewerSeat);
  // A sealed bid that is not the viewer's own is not a number the chart may draw.
  const bids = hand.bids.map((b, s) => (hand.hiddenBids?.[s] === true && s !== viewerSeat ? null : b));
  const noBids = bids.every((b) => b === null);
  // A penalty game: low score wins and nobody named a number of tricks.
  const points = cardRace !== null || (def.lowScoreWins === true && contract === null && noBids);
  const worth = (card: Card): number => (cardRace ? cardRace.points(card) : penaltyOf(def, hand, card));

  const needOf = (side: readonly SeatIndex[]): number | null => {
    if (cardRace && contract) return side.includes(contract.declarer) ? cardRace.need : cardRace.total - cardRace.need + 1;
    if (points) return null;
    if (contract !== null) {
      if (contract.misere) return null;
      const { need, toSet } = contractTricks(def, contract);
      // Only where the contract counts this hand's tricks (not Pitch's points or Pinochle's).
      if (need <= 0 || need + toSet - 1 !== done.length) return null;
      return side.includes(contract.declarer) ? need : toSet;
    }
    const named = side.map((s) => bids[s]).filter((b): b is number => b !== null && b !== undefined);
    if (named.length === 0) return null;
    const sum = named.reduce((a, b) => a + b, 0);
    return sum > 0 && sum <= done.length ? sum : null;
  };

  const lines: RaceLine[] = sides.map((side) => {
    let n = 0;
    const counts = done.map((t) => {
      if (side.includes(t.winner)) n += points ? t.plays.reduce((p, play) => p + worth(play.card), 0) : 1;
      return n;
    });
    const need = needOf(side);
    const at = need === null ? -1 : counts.findIndex((c) => c >= need);
    return { seats: side, mine: sideOf(side[0]!) === mySide, counts, need, reachedAt: at < 0 ? null : at + 1 };
  });
  const top = Math.max(1, ...lines.map((l) => Math.max(l.counts[l.counts.length - 1] ?? 0, l.need ?? 0)));
  const tricks = done.map((t) => {
    const card = t.plays.find((p) => p.seat === t.winner)?.card;
    // The chart prints rank over suit: a card with no suit mark (Rook's bird) gets an empty one.
    return { winner: t.winner, mine: sideOf(t.winner) === mySide, card: card ? `${rankLabel(card)}${SUIT_SYM[card.suit] || '\u200b'}` : '' };
  });
  return { unit: points ? 'points' : 'tricks', lines, max: top, tricks };
}
