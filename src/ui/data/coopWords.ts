// The longer words of a co-operative hand: what an order asks, what a postcard
// said, and why a lot was lost. Kept apart from `coop.ts` (which the goal bar
// reads on the first screen) so they load with the co-op table and the hand
// summary, not before.

import type { Card, HandState, Signal, Task } from '../../core/types.js';
import { SUIT_SYM } from './cardLabels.js';
import { cardWords, orderWords } from './coop.js';

/** What an order asks, in a sentence, for the picker and the seat card. */
export function orderMeaning(task: Task): string {
  switch (task.kind) {
    case 'letter': {
      const mark = task.mark === 'first' ? ', before any other letter' : task.mark === 'last' ? ', after every other letter' : typeof task.mark === 'number' ? ', in its numbered turn' : '';
      return `Win the trick this card is played to${mark}.`;
    }
    case 'lieLow':
      return 'Win no trick at all, and take no other order.';
    case 'count':
      return 'Name a number and win exactly that many tricks.';
    case 'handDelivery':
      return 'This card must itself win a trick. It belongs to the whole table.';
    case 'hornOne':
      return 'Horn I must win a trick that holds a letter, and the letter must still reach its courier. It is dealt to the courier who holds Horn I, and the last letter unclaimed is kept for them.';
    case 'bundle':
      return 'Win the one trick that both of these cards are played to.';
    case 'turnedUp':
      return 'The first card led in this suit is turned up as a letter: win that trick.';
    case 'deadDrop':
      return 'This card must be thrown away: played to a trick led in another suit. It belongs to the whole table.';
    case 'splitShift':
      return 'Two couriers take this between them: both must end the hand on the same number of tricks, and not on none. The hand is played to the last card.';
    case 'rollCall':
      return 'Every courier must win at least one trick. It belongs to the whole table.';
    case 'whistle':
      return `Every letter must be delivered within the first ${task.value ?? '?'} tricks. It belongs to the whole table.`;
    case 'smallChange':
      return 'Some trick must be won by an Ace or a 2 of a suit. It belongs to the whole table.';
    case 'firstTrick':
      return 'Win the first trick. The Postmaster, who leads it, may not take this order.';
    case 'tail':
      return 'Win the last trick. The hand is played to the last card. The Postmaster may not take this order.';
    case 'quietHorns':
      return 'A rule for the night: nobody may play a Horn (a Horn always takes its trick). Finish before someone has nothing else left.';
    case 'noRepeat':
      return 'A rule for the night: nobody may win two tricks in a row.';
    default:
      return '';
  }
}

const ORDINAL = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth'];

/** When a marked letter must come in, as a word: "first", "last", "second"; empty for a plain letter. */
export const markTurn = (task: Task): string =>
  task.mark === undefined ? '' : task.mark === 'first' ? 'first' : task.mark === 'last' ? 'last' : (ORDINAL[task.mark] ?? `number ${task.mark}`);

/**
 * An order said to the courier who holds it, split round the cards it names
 * (the cards are drawn between the two halves): ["Win the trick with",
 * "before any other letter"]. `tricks` is the courier's count so far, for the
 * order that is a count.
 */
export function orderAsk(task: Task, tricks?: number): readonly [string, string] {
  switch (task.kind) {
    case 'letter':
      return [
        'Win the trick with',
        task.mark === 'first' ? 'before any other letter' : task.mark === 'last' ? 'after every other letter' : typeof task.mark === 'number' ? `as letter number ${task.mark}` : '',
      ];
    case 'lieLow':
      return ['Win no trick at all', ''];
    case 'count':
      return [
        task.value === undefined ? 'Win exactly the number of tricks you name' : `Win exactly ${task.value} ${task.value === 1 ? 'trick' : 'tricks'}`,
        tricks !== undefined && task.status === 'open' ? `(you have ${tricks})` : '',
      ];
    case 'bundle':
      return ['Win one trick that holds both', ''];
    case 'turnedUp':
      return task.card ? ['Win the trick with', ''] : [`Win the first trick led in ${task.suit ? SUIT_SYM[task.suit as keyof typeof SUIT_SYM] : 'its suit'}`, ''];
    case 'splitShift':
      return ['End on the same number of tricks as the other courier in this, and not on none', ''];
    case 'firstTrick':
      return ['Win the first trick', ''];
    case 'tail':
      return ['Win the last trick', ''];
    case 'handDelivery':
      return ['', 'must itself win a trick'];
    case 'hornOne':
      return ['', 'must win a trick that holds a letter'];
    case 'deadDrop':
      return ['', 'must be thrown away on a trick led in another suit'];
    case 'whistle':
      return [`Every letter delivered by trick ${task.value ?? '?'}`, ''];
    case 'smallChange':
      return ['An Ace or a 2 must win a trick', ''];
    case 'quietHorns':
      return ['Nobody plays a Horn', ''];
    case 'noRepeat':
      return ['Nobody wins two tricks in a row', ''];
    default:
      return [orderWords(task), ''];
  }
}

/** What a postcard said about its card: "highest", "only", "3 held"; empty for the card alone. */
export const postcardWords = (signal: Signal): string => signal.tag ?? (signal.count !== undefined ? `${signal.count} held` : '');

/** Has this card been played yet? (A postcard stays by its seat until its card is played.) */
export function cardPlayed(hand: HandState, card: Card): boolean {
  if (hand.completedTricks.some((t) => t.plays.some((p) => p.card.id === card.id))) return true;
  return hand.phase.kind === 'playing' && hand.phase.trick.plays.some((p) => p.card.id === card.id);
}

/** The order that lost the lot, in words: "7♣ went to Oedipa", "Mucho took a trick". */
export function failureWords(hand: HandState, names: readonly string[]): string | null {
  const failed = hand.coop?.tasks.find((t) => t.status === 'failed');
  if (!failed) return null;
  const who = failed.owner !== null ? (names[failed.owner] ?? 'A courier') : 'The table';
  const trick = failed.settledAt !== undefined ? hand.completedTricks[failed.settledAt] : undefined;
  const taker = trick ? (names[trick.winner] ?? 'another courier') : 'another courier';
  switch (failed.kind) {
    case 'letter': {
      const fell = trick?.plays.some((p) => p.card.id === failed.card?.id) ?? false;
      const obj = (n: string): string => (n === 'You' ? 'you' : n);
      return fell ? `${cardWords(failed.card!)} went to ${obj(taker)}, not ${obj(who)}` : `${orderWords(failed)} was delivered out of turn`;
    }
    case 'lieLow':
      return `${who} had to lie low and took a trick`;
    case 'count':
      return `${who} called exactly ${failed.value ?? '?'} and missed it`;
    case 'handDelivery':
      return `${cardWords(failed.card!)} was beaten`;
    case 'hornOne':
      return trick?.plays.some((p) => p.card.id === failed.card?.id) ? (trick.plays.find((p) => p.seat === trick.winner)?.card.id === failed.card?.id ? 'Horn I won a trick with no letter in it' : 'Horn I was beaten') : 'The letters went and Horn I carried none';
    case 'bundle':
      return trick && [failed.card, failed.also].every((c) => trick.plays.some((p) => p.card.id === c?.id)) ? `The bundle went to ${taker}, not ${who}` : 'The bundle was split between two tricks';
    case 'turnedUp':
      return failed.card ? `${cardWords(failed.card)} turned up and went to ${taker}, not ${who}` : 'The suit ran out before it was led';
    case 'deadDrop':
      return `${cardWords(failed.card!)} was played in its own suit, not thrown away`;
    case 'splitShift':
      return 'The split shift did not come out even';
    case 'rollCall':
      return 'A courier was left without a trick';
    case 'whistle':
      return `The whistle went at trick ${failed.value ?? '?'} with a letter undelivered`;
    case 'smallChange':
      return 'No trick went to an Ace or a 2';
    case 'firstTrick':
      return `${who} had to win the first trick, and ${taker} did`;
    case 'tail':
      return `${who} had to win the last trick, and ${taker} did`;
    case 'quietHorns':
      return `${taker} played a Horn`;
    case 'noRepeat':
      return `${taker} won two tricks running`;
    default:
      return orderWords(failed);
  }
}
