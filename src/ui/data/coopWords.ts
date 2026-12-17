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
      return 'Horn I must win a trick that has a letter in it, and that letter must still go to its own courier. So this order is dealt to whoever holds Horn I, and one letter is kept for them to take.';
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

/** What each kind of order is called, for the key at the briefing. A postmark ("mark") is listed as a kind of its own. */
const KIND_NAME: Readonly<Record<string, string>> = {
  letter: 'A letter',
  mark: 'A stamped letter',
  lieLow: 'Lie low',
  count: 'The count',
  handDelivery: 'Hand delivery',
  hornOne: 'Horn I’s errand',
  bundle: 'A bundle',
  turnedUp: 'A turned-up letter',
  deadDrop: 'A dead drop',
  splitShift: 'Split shift',
  rollCall: 'Roll call',
  whistle: 'The whistle',
  smallChange: 'Small change',
  firstTrick: 'First trick',
  tail: 'Last trick',
  quietHorns: 'Quiet Horns',
  noRepeat: 'No two running',
};

/**
 * The key to a lot's orders: each kind dealt, once, by name and with what it
 * asks, in the order the lot lists them. It is what a courier reads the first
 * time a kind turns up (a touch screen has no hover to ask an order what it means).
 */
export function orderKey(tasks: readonly Task[]): readonly { readonly kind: string; readonly name: string; readonly asks: string }[] {
  const out: { kind: string; name: string; asks: string }[] = [];
  const add = (kind: string, asks: string): void => {
    if (!out.some((o) => o.kind === kind)) out.push({ kind, name: KIND_NAME[kind] ?? kind, asks });
  };
  for (const task of tasks) {
    if (task.kind === 'letter') {
      add('letter', 'Its courier must win the trick the card is played to, whoever holds the card.');
      if (task.mark !== undefined) add('mark', 'First goes before any other letter and Last after every other. Numbered letters go in the order of their numbers.');
    } else {
      const { value: _named, ...bare } = task;
      add(task.kind, orderMeaning(task.kind === 'count' ? (bare as Task) : task));
    }
  }
  return out;
}

const ORDINAL = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth'];

/** The numbered letters of a lot, in their order, when the numbers leave some letter free (so "first" would say too much). */
function looseChain(all: readonly Task[] | undefined): readonly Task[] | null {
  const letters = (all ?? []).filter((t) => t.kind === 'letter');
  const chain = letters.filter((t) => typeof t.mark === 'number').sort((a, b) => (a.mark as number) - (b.mark as number));
  return chain.length > 0 && chain.length < letters.length ? chain : null;
}

/**
 * When a marked letter must come in: "first", "last", "second"; empty for a
 * plain letter. `all` is the lot's orders: where numbered letters stand
 * beside a letter with no number, No. 1 need not be the first letter
 * delivered, only ahead of No. 2, so the words name the letter it is tied to
 * ("before 7♥", "after 3♦") in place of a place in the whole night.
 */
export function markTurn(task: Task, all?: readonly Task[]): string {
  if (task.mark === undefined) return '';
  if (task.mark === 'first' || task.mark === 'last') return task.mark;
  const chain = looseChain(all);
  const at = chain?.findIndex((t) => t.card?.id === task.card?.id) ?? -1;
  if (chain && at >= 0) {
    const tied = at === 0 ? chain[1] : chain[at - 1];
    if (tied?.card) return `${at === 0 ? 'before' : 'after'} ${cardWords(tied.card)}`;
  }
  return ORDINAL[task.mark] ?? `number ${task.mark}`;
}

/**
 * An order said to the courier who holds it, split round the cards it names
 * (the cards are drawn between the two halves): ["Win the trick with",
 * "before any other letter"]. `tricks` is the courier's count so far, for the
 * order that is a count.
 */
export function orderAsk(task: Task, tricks?: number, all?: readonly Task[]): readonly [string, string] {
  switch (task.kind) {
    case 'letter': {
      // A numbered letter is said as the seats say it: "second of the letters", or "after 3♦" where a letter is free.
      const turn = markTurn(task, all);
      const when = task.mark === 'first' ? 'before any other letter' : task.mark === 'last' ? 'after every other letter' : turn === '' || / /.test(turn) ? turn : `${turn} of the letters`;
      return ['Win the trick with', when];
    }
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
      return ['', 'must win a trick that has a letter in it'];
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
  /** A name in the middle of a sentence: "went to you, not Oedipa". */
  const obj = (n: string): string => (n === 'You' ? 'you' : n);
  const trick = failed.settledAt !== undefined ? hand.completedTricks[failed.settledAt] : undefined;
  const taker = trick ? (names[trick.winner] ?? 'another courier') : 'another courier';
  switch (failed.kind) {
    case 'letter': {
      const fell = trick?.plays.some((p) => p.card.id === failed.card?.id) ?? false;
      return fell ? `${cardWords(failed.card!)} went to ${obj(taker)}, not ${obj(who)}` : `${orderWords(failed)} was delivered out of turn`;
    }
    case 'lieLow':
      return `${who} had to lie low and took a trick`;
    case 'count': {
      // Over the number, or too few tricks left to reach it.
      const took = failed.owner !== null ? hand.completedTricks.filter((t) => t.winner === failed.owner).length : 0;
      const called = failed.value ?? 0;
      return took > called ? `${who} called exactly ${called} and took ${took}` : `${who} called exactly ${called} and could no longer reach it`;
    }
    case 'handDelivery':
      return `${cardWords(failed.card!)} was beaten`;
    case 'hornOne':
      return trick?.plays.some((p) => p.card.id === failed.card?.id) ? (trick.plays.find((p) => p.seat === trick.winner)?.card.id === failed.card?.id ? 'Horn I won a trick with no letter in it' : 'Horn I was beaten') : 'The letters went and Horn I carried none';
    case 'bundle':
      return trick && [failed.card, failed.also].every((c) => trick.plays.some((p) => p.card.id === c?.id)) ? `The bundle went to ${obj(taker)}, not ${obj(who)}` : 'The bundle was split between two tricks';
    case 'turnedUp':
      return failed.card ? `${cardWords(failed.card)} turned up and went to ${obj(taker)}, not ${obj(who)}` : 'The suit ran out before it was led';
    case 'deadDrop':
      return `${cardWords(failed.card!)} was played in its own suit, not thrown away`;
    case 'splitShift': {
      const pair = (hand.coop?.tasks ?? []).filter((t) => t.kind === 'splitShift' && t.owner !== null).map((t) => t.owner!);
      const took = (seat: number): number => hand.completedTricks.filter((t) => t.winner === seat).length;
      if (pair.length !== 2) return 'The split shift did not come out even';
      const [a, b] = pair as [number, number];
      if (took(a) === 0 && took(b) === 0) return `The split shift came out blank: ${names[a] ?? 'one'} and ${obj(names[b] ?? 'the other')} won no trick`;
      return `The split shift did not come out even: ${names[a] ?? 'one'} on ${took(a)}, ${obj(names[b] ?? 'the other')} on ${took(b)}`;
    }
    case 'rollCall': {
      const idle = names.filter((_, seat) => (hand.hands[seat]?.length ?? 0) + hand.completedTricks.filter((t) => t.plays.some((p) => p.seat === seat)).length > 0 && !hand.completedTricks.some((t) => t.winner === seat));
      return idle.length === 1 ? `${idle[0]} ${idle[0] === 'You' ? 'were' : 'was'} left without a trick` : 'Too few tricks were left for every courier to win one';
    }
    case 'whistle':
      return `The whistle went at trick ${failed.value ?? '?'} with a letter undelivered`;
    case 'smallChange':
      return 'No trick went to an Ace or a 2';
    case 'firstTrick':
      return `${who} had to win the first trick, and ${obj(taker)} did`;
    case 'tail':
      return `${who} had to win the last trick, and ${obj(taker)} did`;
    case 'quietHorns':
      return `${taker} played a Horn`;
    case 'noRepeat':
      return `${taker} won two tricks running`;
    default:
      return orderWords(failed);
  }
}
