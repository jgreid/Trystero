// The daily hand: one deal of Hearts and one of Spades a day, the same for
// everyone. You sit South with three Expert bots (in Spades the one across is
// your partner), play the one hand, and it is scored the way a club scores a
// board: against a field. Eight bot tables play the same cards with a bot in
// your chair (two Beginners, three Standards, three Experts), and the day's
// figure is how many of the eight you beat. One hand of Hearts is too short to
// mean anything as points; "beat 6 of 8 tables with these cards" does, and it
// is the same sum for a friend who played the same deal.
//
// Everything here is pure: the date's deal and number, the standing against
// the field, the words and the line to share. The page (DailyHandApp) plays
// the hand, has the field played on the other-table worker and keeps the
// result.

import { dealHand, makeMatch } from '../../core/engine.js';
import type { GameDef, HandState, MatchState, SeatIndex } from '../../core/types.js';
import { hearts } from '../../games/hearts.js';
import { spades } from '../../games/spades.js';
import { mulberry32 } from '../../modules/prng.js';
import { DAY_MS, dayNumber } from '../../wire/dayKeys.js';
import { pointSquares, pointTricks, sideSquares, sideTricks } from './dailyLink.js';
import { streakText, type Streak } from './dailyStreak.js';

export type DailyHandGame = 'hearts' | 'spades';

export interface DailyHandSpec {
  readonly id: DailyHandGame;
  readonly def: GameDef;
  /** "Hearts": the game by name, in the header and the share line. */
  readonly title: string;
  /** Hearts: the fewer points the better. */
  readonly lowWins: boolean;
  readonly resultsKey: string;
  readonly progressKey: string;
}

export const DAILY_HANDS: Readonly<Record<DailyHandGame, DailyHandSpec>> = {
  hearts: { id: 'hearts', def: hearts, title: 'Hearts', lowWins: true, resultsKey: 'trystero:daily-hearts:results', progressKey: 'trystero:daily-hearts:progress' },
  spades: { id: 'spades', def: spades, title: 'Spades', lowWins: false, resultsKey: 'trystero:daily-spades:results', progressKey: 'trystero:daily-spades:progress' },
};

/** `?daily=hearts` / `?daily=spades` in a page's query, else null. */
export function dailyHandFromSearch(search: string): DailyHandGame | null {
  const m = /[?&]daily=(hearts|spades)\b/.exec(search);
  return m ? (m[1] as DailyHandGame) : null;
}

/** The bots at the player's own table, and in the three other chairs of every field table. */
export const HOUSE = 'forecaster';
/** Who sits in the player's chair at each of the field's tables. */
export const FIELD_CHAIRS: readonly string[] = ['novice', 'novice', 'tactician', 'tactician', 'tactician', 'forecaster', 'forecaster', 'forecaster'];

/** The first daily hand; its number is #1. */
export const HAND_LAUNCH = '2026-12-18';
const LAUNCH = Math.round(Date.UTC(2026, 11, 18) / DAY_MS);

/** FNV-1a: a 32-bit seed from a string. */
function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export interface DailyHandDeal {
  readonly key: string;
  /** "#12": days since launch, counted from 1. */
  readonly number: number;
  readonly seed: number;
  readonly match: MatchState;
  readonly hand: HandState;
}

/**
 * The deal for a date: the same cards for everyone. The day's number is the
 * hand's number too, so Hearts' pass goes left, right, across and nowhere in
 * turn through the week, and the deal moves round the table.
 */
export function dailyHandDeal(spec: DailyHandSpec, key: string): DailyHandDeal {
  const index = dayNumber(key) - LAUNCH;
  const turn = ((index % 4) + 4) % 4;
  const seed = hash32(`trystero-daily-${spec.id}:${key}`);
  // dealHand deals hand `handNumber + 1` from the seat after `dealer` (seat 0 on a match's first hand).
  const match: MatchState = { ...makeMatch(spec.def), handNumber: turn, dealer: ((turn + 3) % 4) as SeatIndex };
  return { key, number: index + 1, seed, match, hand: dealHand(spec.def, match, mulberry32(seed)) };
}

export interface Standing {
  /** Field tables the player's score beat outright. */
  readonly beaten: number;
  /** Field tables with the player's own score. */
  readonly tied: number;
  readonly tables: number;
  /** The field's scores in the player's chair, best first. */
  readonly field: readonly number[];
}

/** Where `score` stands in `field` (each the score in the player's chair). */
export function standing(score: number, field: readonly number[], lowWins: boolean): Standing {
  const better = (a: number, b: number): boolean => (lowWins ? a < b : a > b);
  return {
    beaten: field.filter((f) => better(score, f)).length,
    tied: field.filter((f) => f === score).length,
    tables: field.length,
    field: [...field].sort((a, b) => (lowWins ? a - b : b - a)),
  };
}

/** The standing as one figure from −4 to +4 at eight tables: tables beaten less tables lost to, halved. */
export const margin = (s: Pick<Standing, 'beaten' | 'tied' | 'tables'>): number => (s.beaten - (s.tables - s.beaten - s.tied)) / 2;

export interface DailyHandResult {
  readonly key: string;
  readonly number: number;
  /** The player's score for the hand: Hearts' points taken, Spades' points for the side. */
  readonly score: number;
  /** Hearts: the player took every point. */
  readonly moon?: true;
  /** Spades: what the side bid and took. */
  readonly bid?: number;
  readonly took?: number;
  readonly beaten: number;
  readonly tied: number;
  readonly field: readonly number[];
  /** The tricks in order (dailyLink.ts: `pointTricks` at Hearts, `sideTricks` at Spades), kept since 5.2 for the share text's squares. */
  readonly tricks?: string;
}

/** The scored hand as the day's result against `field` (the field's scores in seat 0). */
export function resultOf(spec: DailyHandSpec, deal: Pick<DailyHandDeal, 'key' | 'number'>, hand: HandState, field: readonly number[]): DailyHandResult | null {
  if (hand.phase.kind !== 'scoring') return null;
  const r = hand.phase.result;
  const score = r.handScores[0];
  const s = standing(score, field, spec.lowWins);
  const partner = spec.def.partnerships ? 2 : null;
  return {
    key: deal.key,
    number: deal.number,
    score,
    ...(r.shotTheMoon === 0 ? { moon: true as const } : {}),
    ...(partner !== null
      ? {
          bid: (hand.bids[0] ?? 0) + (hand.bids[partner] ?? 0),
          took: hand.completedTricks.filter((t) => t.winner === 0 || t.winner === partner).length,
        }
      : {}),
    beaten: s.beaten,
    tied: s.tied,
    field: s.field,
    tricks: partner !== null ? sideTricks(hand, [0, partner]) : pointTricks(spec.def, hand, 0),
  };
}

const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
const points = (n: number): string => `${n} point${n === 1 ? '' : 's'}`;

/** What the player did, in a line: "You took 4 points", "You shot the moon", "Your side bid 7 and took 8: +71". */
export function playedWords(spec: DailyHandSpec, r: DailyHandResult): string {
  if (spec.lowWins) return r.moon ? 'You shot the moon' : r.score === 0 ? 'You took no points' : `You took ${points(r.score)}`;
  return r.bid === undefined ? `Your side scored ${signed(r.score)}` : `Your side bid ${r.bid} and took ${r.took ?? 0}: ${signed(r.score)}`;
}

/** The headline: "Beat 6 of 8 tables", "Beat all 8 tables", "Level with all 8 tables". */
export function standingWords(r: Pick<DailyHandResult, 'beaten' | 'tied' | 'field'>): string {
  const n = r.field.length;
  if (r.beaten === n) return `Beat all ${n} tables`;
  if (r.tied === n) return `Level with all ${n} tables`;
  return `Beat ${r.beaten} of ${n} tables`;
}

/** Under the headline: the tables tied with, when there are some and it is not all of them. */
export function tiedWords(r: Pick<DailyHandResult, 'tied' | 'field'>): string {
  return r.tied > 0 && r.tied < r.field.length ? `level with ${r.tied}` : '';
}

/**
 * The text to paste in a group chat: the standing, the tricks as squares
 * (Hearts: white a trick that cost nothing, red one with hearts in it, black
 * the queen's; Spades: green the side's tricks) and what they came to. No
 * card in it, so it does not spoil the deal, and the link deals this hand
 * whenever it is opened. A streak of two days or more rides along.
 */
export function handShareLine(spec: DailyHandSpec, r: DailyHandResult, url: string, streak?: Streak): string {
  const did = playedWords(spec, r).replace(/^You(r side)? /, '');
  const tied = tiedWords(r);
  const squares = spec.lowWins ? pointSquares(r.tricks) : sideSquares(r.tricks);
  const lines = [`Trystero ${spec.title.toLowerCase()} #${r.number}: ${standingWords(r).toLowerCase()}${tied ? `, ${tied}` : ''}`];
  lines.push(squares === '' ? did : `${squares} ${did}`);
  if (streak !== undefined && streak.current >= 2) lines.push(`${streakText(streak)}.`);
  lines.push(`Same deal: ${url}`);
  return lines.join('\n');
}

/** Each stored day's figure for the streak and the week strip (`margin`: above 0 beat more tables than it lost to). */
export function handDays(results: Readonly<Record<string, DailyHandResult>> | null): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(results ?? {})) {
    if (typeof v?.beaten === 'number' && Array.isArray(v.field)) out[k] = margin({ beaten: v.beaten, tied: v.tied ?? 0, tables: v.field.length });
  }
  return out;
}

/** One score on the result card's row: a field table's, or the player's own. */
export interface FieldMark {
  readonly score: number;
  readonly you: boolean;
}

/** Every table's score in one row, best first, the player's own in its place (ahead of the tables it tied). */
export function fieldRow(spec: DailyHandSpec, r: Pick<DailyHandResult, 'score' | 'field'>): FieldMark[] {
  const better = (a: number, b: number): boolean => (spec.lowWins ? a < b : a > b);
  const sorted = [...r.field].sort((a, b) => (spec.lowWins ? a - b : b - a));
  const at = sorted.filter((f) => better(f, r.score)).length;
  return [...sorted.slice(0, at).map((score) => ({ score, you: false })), { score: r.score, you: true }, ...sorted.slice(at).map((score) => ({ score, you: false }))];
}

/** A bare score for that row: Hearts' points as a number, Spades' with its sign. */
export const markText = (spec: DailyHandSpec, score: number): string => (spec.lowWins ? String(score) : signed(score));

/**
 * The day's result as a friends-board post (src/wire/dailyLeague.ts): the
 * score and the standing. The board works the day's figure out from the
 * standing itself. Shaped here, not in data/dailyLeague.ts, so that file
 * (on the Bridge page's path) carries no second game.
 */
export function handBoardBody(spec: DailyHandSpec, r: DailyHandResult, name: string, streak: number, tester: string) {
  return {
    tester,
    name,
    day: r.key,
    number: r.number,
    imps: r.beaten + r.tied / 2,
    against: 'field' as const,
    nsScore: r.score,
    contract: null,
    result: null,
    streak,
    game: spec.id,
    beaten: r.beaten,
    tied: r.tied,
    tables: r.field.length,
  };
}

/** A friends board's row for a hand: the score in the game's words, then "beat 5 of 8". */
export function boardRowWords(spec: DailyHandSpec, r: { readonly nsScore: number; readonly beaten?: number; readonly tied?: number; readonly tables?: number }): readonly [string, string] {
  const did = spec.lowWins ? points(r.nsScore) : signed(r.nsScore);
  const tied = (r.tied ?? 0) > 0 ? `, level with ${r.tied}` : '';
  return [did, `beat ${r.beaten ?? 0} of ${r.tables ?? 0}${tied}`];
}

/** A friends board's week for a hand: the tables beaten in all (a tie counts half). */
export const boardWeekWords = (figure: number): string => `${figure} table${figure === 1 ? '' : 's'} beaten`;
