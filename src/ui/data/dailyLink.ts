// What a daily result carries into a group chat besides its words: the link
// that deals the same hand, and the row of squares that says how the tricks
// went without saying a card.
//
// The link names the day by its number (`&n=19`, the "#19" of the line above
// it), so a friend who opens it the next morning is dealt the hand the result
// was about, not the new day's: an earlier day plays unscored, and the page
// says so and offers today's. A number that is today's, or not a day yet (a
// friend a time zone ahead), is today's deal, scored as ever: nobody plays
// tomorrow's hand early.
//
// The squares are kept with the stored result as one character a trick, so a
// card reopened later says the same thing. Pure: no storage, no window.

import type { GameDef, HandState, SeatIndex } from '../../core/types.js';
import { addDays, dayNumber } from '../../wire/dayKeys.js';
import { penaltyOf } from './penalties.js';

/** A daily page's address for day number `n`. */
export const dailyLink = (page: string, n: number): string => `${page}&n=${n}`;

/**
 * The day a page's address asks for: `today`, or the earlier day whose number
 * `&n=` gives (`launch` is day #1's key). Anything else in `n` is today.
 */
export function linkedDay(search: string, today: string, launch: string): string {
  const m = /[?&]n=(\d{1,6})(?:&|$)/.exec(search);
  if (m === null) return today;
  const n = Number(m[1]);
  const todays = dayNumber(today) - dayNumber(launch) + 1;
  return n >= 1 && n < todays ? addDays(launch, n - 1) : today;
}

const WEEKDAY = ['Thursday', 'Friday', 'Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday'] as const;
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const;

/** A day key in words: "Tuesday 22 December". */
export function dayWords(key: string): string {
  const [, m, d] = key.split('-').map(Number) as [number, number, number];
  // Day 0 (1970-01-01) was a Thursday.
  return `${WEEKDAY[((dayNumber(key) % 7) + 7) % 7]} ${d} ${MONTH[m - 1]}`;
}

/** A hand's tricks for a side: '1' where one of `seats` won the trick, '0' where the others did. */
export function sideTricks(hand: HandState, seats: readonly SeatIndex[]): string {
  return hand.completedTricks.map((t) => (seats.includes(t.winner) ? '1' : '0')).join('');
}

/**
 * A hand's tricks at a game of points to avoid, for `seat`: '0' a trick that
 * cost it nothing (lost, or won clean), '1' one that cost a point a card
 * (hearts), '2' one that held a dearer card (the queen of spades).
 */
export function pointTricks(def: GameDef, hand: HandState, seat: SeatIndex): string {
  return hand.completedTricks
    .map((t) => {
      if (t.winner !== seat) return '0';
      const costs = t.plays.map((p) => penaltyOf(def, hand, p.card));
      return costs.some((c) => c > 1) ? '2' : costs.some((c) => c > 0) ? '1' : '0';
    })
    .join('');
}

/** Tricks won and lost as squares: green yours, white theirs. Empty when `tricks` is not such a row. */
export function sideSquares(tricks: string | undefined): string {
  return tricks !== undefined && /^[01]+$/.test(tricks) ? [...tricks].map((c) => (c === '1' ? '🟩' : '⬜')).join('') : '';
}

/** Tricks at a game of points to avoid as squares: white clean, red points taken, black the dear card. */
export function pointSquares(tricks: string | undefined): string {
  return tricks !== undefined && /^[012]+$/.test(tricks) ? [...tricks].map((c) => (c === '2' ? '⬛' : c === '1' ? '🟥' : '⬜')).join('') : '';
}
