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
const LAUNCH = Math.round(Date.UTC(2026, 11, 14) / DAY_MS);

/** Tries the table has at the day's deal. */
export const TRIES = 3;

/** Where the page keeps each day's result, and the day in progress. */
export const DISPATCH_RESULTS_KEY = 'trystero:dispatch:results';
export const DISPATCH_PROGRESS_KEY = 'trystero:dispatch:progress';

/**
 * Lots the daily does not deal, and the lot that stands in. Lost property
 * (44) deals its letters blind beside a lie low, and about three deals in ten
 * cannot be cleared by any play (lab/muted-horn.md): no good for a deal that
 * everyone gets once.
 */
const STAND_IN: Readonly<Record<number, number>> = { 44: 49 };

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
  const lot = weekday * CIRCUIT_SIZE + place + 1;
  return STAND_IN[lot] ?? lot;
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
  '0301000001015600010000202321011000000001010200014000100000120000001020111000000000000200101000000110003000000007000103001000000100000000004112011012000001000603200100204020000002000000000030101000000000001030050110050011001000220000000003100000203020000002000101000170102200000000000100302100030011010000000000010005100000103000114000000000001010000000100020310030202220000000001100000020200201001000008041400100002000100010000121100010040001001010011210400000002010121000000000000000100001040110000020001010021211071000210000100002001002210110300201100000001100023000001002010001200100000701000103302010001003000100000000000100000000116000000000010121000050600001000000000000010060000801000002002100000207000001030000002000112310000080';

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
  return `Trystero daily dispatch #${r.number}, lot ${r.lot} “${r.lotName}”: ${tryMarks(r)} ${how}.${run} ${url}`;
}

/** Each stored day as the streak reads it (dailyStreak.ts wants a number a day): the try that delivered, 0 for none. */
export function dispatchDays(results: Readonly<Record<string, DispatchResult>> | null): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(results ?? {})) {
    if (typeof v?.lot === 'number') out[k] = v.delivered ?? 0;
  }
  return out;
}
