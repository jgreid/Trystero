// Words for a co-operative hand (The Muted Horn): an order, a postcard, how
// the lot stands. Pure, and read from the public `HandState.coop` alone, so
// the same words are right at a local table and at a remote one.

import type { Card, CoopState, SeatIndex, Task } from '../../core/types.js';
import { SUIT_SYM, rankLabel } from './cardLabels.js';

export const cardWords = (card: Card): string => (card.suit === 'horn' ? `Horn ${rankLabel(card)}` : `${rankLabel(card)}${SUIT_SYM[card.suit]}`);

/** A postmark: "First", "Last", "No. 2". */
export const markWords = (task: Task): string | null =>
  task.mark === undefined ? null : task.mark === 'first' ? 'First' : task.mark === 'last' ? 'Last' : `No. ${task.mark}`;

/** The orders that name no card: their words are fixed. */
const FIXED: Readonly<Record<string, string>> = {
  lieLow: 'Lie low',
  splitShift: 'Split shift',
  rollCall: 'Every courier wins a trick',
  smallChange: 'An Ace or a 2 must win',
  firstTrick: 'First trick',
  tail: 'Last trick',
  quietHorns: 'No Horn may win',
  noRepeat: 'No two tricks running',
};

/** What follows the card of an order that names one. */
const AFTER: Readonly<Record<string, string>> = { handDelivery: 'must win', hornOne: 'must win a letter', deadDrop: 'thrown away', turnedUp: 'turned up' };

/** An order in a few words: "7♣ First", "Lie low", "Exactly 2", "5♦ must win", "No Horn may win", "First ♣ led". */
export function orderWords(task: Task): string {
  const card = task.card ? cardWords(task.card) : '';
  const k = task.kind;
  if (FIXED[k]) return FIXED[k];
  if (k === 'count') return task.value !== undefined ? `Exactly ${task.value}` : 'The count';
  if (k === 'whistle') return `Letters by trick ${task.value ?? '?'}`;
  if (k === 'bundle') return `${card} and ${task.also ? cardWords(task.also) : '?'} together`;
  if (k === 'turnedUp' && !task.card) return `First ${task.suit ? SUIT_SYM[task.suit as keyof typeof SUIT_SYM] : ''} led`;
  return [k === 'letter' || AFTER[k] ? '' : k, card, markWords(task), AFTER[k]].filter(Boolean).join(' ');
}

export const ordersOf = (coop: CoopState, seat: SeatIndex | null): readonly Task[] => coop.tasks.filter((t) => t.owner === seat);

export const ordersMet = (coop: CoopState): { readonly done: number; readonly total: number } => ({
  done: coop.tasks.filter((t) => t.status === 'done').length,
  total: coop.tasks.length,
});
