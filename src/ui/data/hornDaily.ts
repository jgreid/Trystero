// The daily dispatch: one lot of The Muted Horn a day, the same deal for
// everyone, played at a table of four with three Forecaster couriers.
//
// A co-operative hand has no score to set against a field, so the day is
// scored the way a crossword is: by how many tries it took. The table has
// three tries at the same deal; "delivered at the first try" is the day's best
// result, "returned to sender" its worst. The week has a shape, too: Monday is
// a lot from the first circuit and Sunday one from the last, so the week gets
// harder as the campaign does, and seven weeks walk all forty-nine lots.
//
// Everything here is pure: the date's lot, deal and number, the words for a
// result and the line to share. The page (HornDailyApp) plays it and keeps it.

import { dealHand, makeMatch } from '../../core/engine.js';
import type { HandState, MatchState } from '../../core/types.js';
import { mutedHorn, mutedHornStart } from '../../games/mutedHorn.js';
import { CIRCUITS, CIRCUIT_SIZE, lotAt } from '../../games/mutedHornLots.js';
import type { LotSpec } from '../../modules/mutedHorn.js';
import { mulberry32 } from '../../modules/prng.js';
import { DAY_MS, dayNumber } from '../../wire/dayKeys.js';
import { streakText, type Streak } from './dailyStreak.js';

/** The first daily dispatch; its number is #1. */
export const DISPATCH_LAUNCH = '2026-12-14';
const LAUNCH = Math.round(Date.UTC(2026, 11, 14) / DAY_MS);

/** Tries the table has at the day's deal. */
export const TRIES = 3;

/** Where the page keeps each day's result, and the day in progress. */
export const DISPATCH_RESULTS_KEY = 'trystero:dispatch:results';
export const DISPATCH_PROGRESS_KEY = 'trystero:dispatch:progress';

/** FNV-1a: a 32-bit seed from a string. */
function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * The lot for a date. The weekday picks the circuit (Monday the first,
 * Sunday the seventh); the week picks the lot within it, a different one in
 * each circuit, so a lot comes round every seven weeks.
 */
export function dispatchLot(key: string): number {
  // Day 0 (1970-01-01) was a Thursday, so Mondays are day 4 mod 7.
  const sinceMonday = dayNumber(key) - 4;
  const weekday = ((sinceMonday % 7) + 7) % 7;
  const week = Math.floor(sinceMonday / 7);
  const place = (((week + weekday * 3) % CIRCUIT_SIZE) + CIRCUIT_SIZE) % CIRCUIT_SIZE;
  return weekday * CIRCUIT_SIZE + place + 1;
}

export interface Dispatch {
  readonly key: string;
  /** "#12": days since launch, counted from 1. */
  readonly number: number;
  readonly lot: LotSpec;
  /** The lot's circuit, by name ("Postmarks"). */
  readonly circuit: string;
  readonly seed: number;
  readonly match: MatchState;
  readonly hand: HandState;
}

/**
 * Which deal of the date's lot is the day's, `PICKS[days since launch]`. A
 * deal dealt blind is too often a dead one (on about one day in six a table
 * of Forecasters cleared the date's first deal in none of eight plays), and a
 * daily deal that cannot be won is three wasted tries for everyone. So each
 * date's deals were played by tables of bots (bench/horn-daily.ts) and the
 * pick is the first one they cleared often enough for its weekday: most of
 * the time on a Monday, now and then on a Sunday. The picks are recorded, not
 * worked out on the page, so a change to the bots never changes a day's deal.
 * Past the end of the record the first deal is dealt, unvetted: run the bench
 * again before then (ROADMAP).
 */
export const PICKS_FROM = '2026-12-14';
export const PICKS =
  '0005000000100000010000100000000000000010020000000000000020000000001151010000000000010000302000100100020100000000000003001000010100000000000100000300000100000001000000310010001000000000002110002010000000000000000000000100000100020000000011010000000010000000000100000100102020000000000100000000020100020000000000000001100000000000010001001000000010000400011001000130000000000000000000110000001002021000001000002000000011000000000101010001000000200000010020001000002000001000000000000100000030010101001030000000000110000000100000000100010002100000000210000000001000020100010000000000101000200200022000010000001001000000000001000100010000011020000100000001001001000000000001000000120010200000000110000100100001000000010001000000000200000000';

/** The date's `pick`-th deal of its lot (0: the first). */
export function dispatchAt(key: string, pick: number): Dispatch {
  const lot = lotAt(dispatchLot(key));
  const seed = hash32(`trystero-daily-dispatch:${key}${pick > 0 ? `:${pick}` : ''}`);
  const match = makeMatch(mutedHorn, { targetScore: 1, aux: mutedHornStart(lot.lot) });
  return {
    key,
    number: dayNumber(key) - LAUNCH + 1,
    lot,
    circuit: CIRCUITS[Math.floor((lot.lot - 1) / CIRCUIT_SIZE)]?.name ?? '',
    seed,
    match,
    hand: dealHand(mutedHorn, match, mulberry32(seed)),
  };
}

/** The deal for a date: the same lot, cards and orders for everyone. */
export function dailyDispatch(key: string): Dispatch {
  return dispatchAt(key, Number(PICKS[dayNumber(key) - dayNumber(PICKS_FROM)] ?? 0));
}

export interface DispatchResult {
  readonly key: string;
  readonly number: number;
  readonly lot: number;
  readonly lotName: string;
  /** The try that cleared the lot (1 to TRIES); null: every try failed. */
  readonly delivered: number | null;
  /** Orders met and orders in all, on the last try. */
  readonly ordersMet: number;
  readonly orders: number;
}

const ORDINAL = ['first', 'second', 'third'] as const;

/** The headline: "Delivered at the first try", "Returned to sender". */
export function resultWords(r: DispatchResult): string {
  return r.delivered === null ? 'Returned to sender' : `Delivered at the ${ORDINAL[r.delivered - 1] ?? `${r.delivered}th`} try`;
}

/** One mark a try: ✉ delivered, ✗ failed, · not needed. "✗✉·" */
export function tryMarks(r: DispatchResult): string {
  let out = '';
  for (let t = 1; t <= TRIES; t++) out += r.delivered === null || t < r.delivered ? '✗' : t === r.delivered ? '✉' : '·';
  return out;
}

/**
 * The line to paste in a group chat. It names the lot and the tries and
 * nothing of the cards, so it does not spoil the deal. A streak of two days
 * or more rides along at the end.
 */
export function dispatchShareLine(r: DispatchResult, url: string, streak?: Streak): string {
  const run = streak !== undefined && streak.current >= 2 ? ` ${streakText(streak)}.` : '';
  const how =
    r.delivered === null
      ? `returned to sender, ${r.ordersMet} of ${r.orders} orders met`
      : `delivered at the ${ORDINAL[r.delivered - 1] ?? `${r.delivered}th`} try`;
  return `Trystero dispatch #${r.number}, lot ${r.lot} “${r.lotName}”: ${tryMarks(r)} ${how}.${run}\nSame deal: ${url}`;
}

/** Each stored day as the streak reads it (dailyStreak.ts wants a number a day): the try that delivered, 0 for none. */
export function dispatchDays(results: Readonly<Record<string, DispatchResult>> | null): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(results ?? {})) {
    if (typeof v?.lot === 'number') out[k] = v.delivered ?? 0;
  }
  return out;
}
