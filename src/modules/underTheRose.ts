// Under the Rose: the rules of a proposed game, as pure functions.
//
// An exact-bid trick game with every hand face up and every bid sealed. Seven
// cards each from the standard pack, the next card turned for trump, the
// player on the dealer's left leading. Once a hand, a player about to lead to
// any trick after the first may call another player's bid: right, the player
// called pays the caller the stake and the bid lies face up; wrong, the caller
// pays the stake to the player called. (As first proposed the bank paid a
// right call; the second paper test found nobody would then seal an odd bid.)
// The stake is the number of tricks still to play. Exactly your bid scores 10
// and a point a trick; a miss scores nothing.
//
// This is NOT a game at the table. No GameDef uses it, the engine and the wire
// know nothing of it, and new games are frozen until 5.0. It exists for the
// paper tests (bench/under-the-rose*.ts, lab/under-the-rose.md), which ask
// whether a sealed bid can be read from open play before anything is built.
// Every number here is a first guess the bench is there to tune.

import type { Card, PRNG } from '../core/types.js';
import { buildDeck, STANDARD_52 } from './deck.js';
import { shuffle } from './prng.js';

/** Cards each, as proposed (seven hands of seven tricks make a match of 49). */
export const ROSE_HAND = 7;
/** What making a bid exactly is worth, before a point a trick. */
export const ROSE_MADE = 10;
/** The first trick a call may be made at the lead to (1 = the opening lead). */
export const ROSE_FIRST_CALL = 2;

export interface RoseDeal {
  /** One hand a seat, seat 0 first. */
  readonly hands: readonly (readonly Card[])[];
  /** The card turned for trump: the top of the undealt stock. */
  readonly turned: Card;
}

/** Deal `cards` each to `seats` players from a shuffled pack and turn the next card. */
export function dealRose(seats: number, cards: number, rng: PRNG): RoseDeal {
  if (seats * cards + 1 > 52) throw new Error(`dealRose: ${seats} hands of ${cards} leave no card to turn`);
  const pack = shuffle(buildDeck(STANDARD_52), rng);
  const hands = Array.from({ length: seats }, (_, s) => pack.slice(s * cards, (s + 1) * cards));
  return { hands, turned: pack[seats * cards]! };
}

/**
 * The stake of a call made at the lead to trick `trick` (1-based) of a hand of
 * `cards` tricks: the tricks still to play, that one included. 0 where no
 * call may be made.
 */
export function roseStake(trick: number, cards: number = ROSE_HAND, firstCall: number = ROSE_FIRST_CALL): number {
  if (trick < firstCall || trick > cards) return 0;
  return cards - trick + 1;
}

/** A hand's score for a seat that bid `bid` and took `tricks`, calls apart. */
export const roseScore = (bid: number, tricks: number): number => (bid === tricks ? ROSE_MADE + tricks : 0);
