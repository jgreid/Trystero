// The whole deal, rebuilt for the end-of-hand recap: each seat's cards are
// what it still holds plus every card it played (completed tricks and any
// trick still on the table). Works the same for a local hand and a remote one,
// since played cards are public; where a seat still holds hidden cards (a
// remote viewer's opponents on a passed-out Bridge board) there is nothing to
// show, and the recap is left out. Hearts shows the hands after the pass.

import type { Card, HandState, SeatTuple } from '../../core/types.js';

export function recapHands(state: HandState): SeatTuple<readonly Card[]> | null {
  const hands: [Card[], Card[], Card[], Card[]] = [
    [...state.hands[0]],
    [...state.hands[1]],
    [...state.hands[2]],
    [...state.hands[3]],
  ];
  const plays = state.completedTricks.flatMap((t) => t.plays);
  if (state.phase.kind === 'playing') plays.push(...state.phase.trick.plays);
  for (const p of plays) hands[p.seat].push(p.card);
  if (hands.some((h) => h.some((c) => c.id.startsWith('__placeholder')))) return null;
  if (hands.every((h) => h.length === 0)) return null;
  return hands;
}
