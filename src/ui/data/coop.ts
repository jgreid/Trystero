// Words for a co-operative hand (The Muted Horn): an order, a postcard, how
// the lot stands. Pure, and read from the public `HandState.coop` alone, so
// the same words are right at a local table and at a remote one.

import type { Card, CoopState, SeatIndex, Task } from '../../core/types.js';
import { SUIT_SYM, rankLabel } from './cardLabels.js';

export const cardWords = (card: Card): string => (card.suit === 'horn' ? `Horn ${rankLabel(card)}` : `${rankLabel(card)}${SUIT_SYM[card.suit]}`);

/** A postmark: "First", "Last", "No. 2". */
export const markWords = (task: Task): string | null =>
  task.mark === undefined ? null : task.mark === 'first' ? 'First' : task.mark === 'last' ? 'Last' : `No. ${task.mark}`;

/** An order in a few words: "7♣ First", "Lie low", "Exactly 2", "5♦ must win", "No Horn may win". */
export function orderWords(task: Task): string {
  const card = task.card ? cardWords(task.card) : '';
  switch (task.kind) {
    case 'letter':
      return [card, markWords(task)].filter(Boolean).join(' ');
    case 'lieLow':
      return 'Lie low';
    case 'count':
      return task.value !== undefined ? `Exactly ${task.value}` : 'The count';
    case 'handDelivery':
      return `${card} must win`;
    case 'smallChange':
      return 'An Ace or a 2 must win';
    case 'firstTrick':
      return 'First trick';
    case 'tail':
      return 'Last trick';
    case 'quietHorns':
      return 'No Horn may win';
    case 'noRepeat':
      return 'No two tricks running';
    default:
      return [task.kind, card].filter(Boolean).join(' ');
  }
}

export const ordersOf = (coop: CoopState, seat: SeatIndex | null): readonly Task[] => coop.tasks.filter((t) => t.owner === seat);

export const ordersMet = (coop: CoopState): { readonly done: number; readonly total: number } => ({
  done: coop.tasks.filter((t) => t.status === 'done').length,
  total: coop.tasks.length,
});
