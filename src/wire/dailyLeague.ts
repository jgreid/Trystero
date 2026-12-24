// Friends boards for the daily Bridge board: a small private leaderboard that
// a player starts, shares as a link, and their friends join. Everyone plays
// the same deal (it is the same for everyone anyway); the board shows who has
// played today and, once you have played it yourself, how everyone did, plus
// a Monday-to-Sunday table of IMPs.
//
// One board holds the daily hands of Hearts and Spades too (`LeagueGame`):
// the same friends and the same link, a table per game. A hand's figure is
// the field tables it beat (a tie counts half), where Bridge's is IMPs; a
// result with no `game` is the Bridge board's, as every one was before 4.9.
//
// One module for both ends: the UI builds the bodies (src/ui/data/
// dailyLeague.ts), the Worker validates them here before its DailyLeague
// Durable Object (worker/src/DailyLeague.ts) stores them, and the standings
// are worked out here too (`standings`) so the Worker and tests share them.
// It is not part of the game protocol (STAGE3_PROTOCOL.md).
//
// Fairness, the daily board's rule: only the day's first, scored play counts.
// The page posts only that result (never a replay), and the store keeps the
// first result per player per day and sets a second aside (204, not an error:
// the board has that day, which is what the sender wanted). Spoilers: until
// you have posted today's result, the board answers with names only — who
// has played, not what they scored — and the weekly table leaves today out.
//
// The play: a Bridge result may carry how the hand was bid and played
// (`play`, src/wire/handRecord.ts: the calls, then the cards, a few hundred
// characters). The board hands it back on today's rows, which only someone who
// has played today is sent, so a friend's line can be opened beside one's own
// (the post-mortem). It is kept as long as the result is.
//
// Trust: the scores are computed in the browser (the field of bot tables is
// played there). A friends board is among people who know each other, so the
// store bounds every field instead of re-playing the deal.

/** A board's code: 8 characters of Crockford-style base32 (no I, L, O, U). */
export const LEAGUE_CODE_RE = /^[0-9A-HJKMNP-TV-Z]{8}$/;
const CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const MAX_NAME = 24;
/** Players on one board. A board is for friends, not the world. */
export const MAX_LEAGUE_MEMBERS = 50;
/** Days a result may be posted after its date: joining mid-week brings this week's results along. */
export const BACKFILL_DAYS = 7;
/** Days of results a board keeps. */
export const KEEP_DAYS = 35;
export const MAX_LEAGUE_BODY_BYTES = 1024;
const TESTER_RE = /^[A-Za-z0-9_-]{8,64}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

import { DAY_MS, addDays, dayNumber, weekStart } from './dayKeys.js';
import { PLAY_RE } from './handRecord.js';

export { addDays, dayNumber, weekStart };

/** Mint a board code from 8 random bytes (the Worker passes Web Crypto's). */
export function leagueCode(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < 8; i++) out += CODE_ALPHABET[(bytes[i] ?? 0) & 31];
  return out;
}

/** Normalize a typed code: upper case, the look-alikes read as digits. */
export function normalizeCode(raw: string): string | null {
  const code = raw.trim().toUpperCase().replace(/[IL]/g, '1').replace(/O/g, '0');
  return LEAGUE_CODE_RE.test(code) ? code : null;
}

/** A display name: trimmed, control characters gone, at most MAX_NAME. Null when nothing is left. */
export function cleanName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  // eslint-disable-next-line no-control-regex -- stripping them is the point
  const name = raw.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, MAX_NAME).trim();
  return name === '' ? null : name;
}

/** The daily hands a board keeps beside the Bridge board (which has no `game`). */
export const LEAGUE_GAMES = ['hearts', 'spades'] as const;
export type LeagueGame = (typeof LEAGUE_GAMES)[number];
export const isLeagueGame = (v: unknown): v is LeagueGame => LEAGUE_GAMES.includes(v as LeagueGame);
/** The most tables a hand's field may have. */
const MAX_FIELD = 16;

export interface LeagueCreate {
  /** The board's name ("Jeff's table"). */
  readonly name: string;
}

export interface LeagueResult {
  /** The player's anonymous per-browser id (src/ui/data/feedback.ts testerId). Never shown. */
  readonly tester: string;
  readonly name: string;
  /** The day's key, `YYYY-MM-DD` (the player's own date; the deal is keyed by it). */
  readonly day: string;
  /** The daily board number (#12). */
  readonly number: number;
  /** The headline IMPs (against the field, or par when the field failed). */
  readonly imps: number;
  readonly against: 'field' | 'par';
  readonly nsScore: number;
  /** "4♠ by S" or null when passed out. */
  readonly contract: string | null;
  /** "=", "+1", "−2", or null when passed out. */
  readonly result: string | null;
  /** The player's streak after this day (shown on the weekly table). */
  readonly streak: number;
  /** How the board was bid and played (handRecord.ts). Absent from a browser before 5.1 and on a daily hand. */
  readonly play?: string;
  /**
   * A daily hand (absent: the Bridge board). Then `imps` is the day's figure,
   * `beaten` plus half of `tied` (worked out here, never taken from the
   * sender), `nsScore` the player's score for the hand, `against` 'field',
   * and `contract` and `result` null.
   */
  readonly game?: LeagueGame;
  /** A daily hand: field tables beaten, tied with, and in all. */
  readonly beaten?: number;
  readonly tied?: number;
  readonly tables?: number;
}

/** What the store keeps per result: the submission and when it arrived. */
export interface LeagueEntry extends LeagueResult {
  readonly ts: number;
}

export interface LeagueMeta {
  readonly name: string;
  readonly created: number;
}

export interface LeagueMember {
  readonly name: string;
  readonly streak: number;
  /** The last day they posted a Bridge board ('' for a member who has only played daily hands). */
  readonly last: string;
  /** Per daily hand: the streak after, and the day of, the last one posted. */
  readonly games?: Partial<Record<LeagueGame, { readonly streak: number; readonly last: string }>>;
}

export type ParseResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const intIn = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
const shortOrNull = (v: unknown, max: number): v is string | null => v === null || (typeof v === 'string' && v.length > 0 && v.length <= max);

export function parseLeagueCreate(raw: unknown): ParseResult<LeagueCreate> {
  if (!isRecord(raw)) return { ok: false, error: 'body must be an object' };
  const name = cleanName(raw.name);
  return name === null ? { ok: false, error: 'bad name' } : { ok: true, value: { name } };
}

export function parseLeagueResult(raw: unknown): ParseResult<LeagueResult> {
  if (!isRecord(raw)) return { ok: false, error: 'body must be an object' };
  const { tester, day, number, imps, against, nsScore, contract, result, streak } = raw;
  if (typeof tester !== 'string' || !TESTER_RE.test(tester)) return { ok: false, error: 'bad tester' };
  const name = cleanName(raw.name);
  if (name === null) return { ok: false, error: 'bad name' };
  if (typeof day !== 'string' || !DAY_RE.test(day)) return { ok: false, error: 'bad day' };
  if (!intIn(number, 1, 100_000)) return { ok: false, error: 'bad number' };
  if (!intIn(streak, 0, 100_000)) return { ok: false, error: 'bad streak' };
  if (raw.game !== undefined) {
    const { game, beaten, tied, tables } = raw;
    if (!isLeagueGame(game)) return { ok: false, error: 'bad game' };
    if (!intIn(tables, 1, MAX_FIELD) || !intIn(beaten, 0, tables) || !intIn(tied, 0, tables - beaten)) return { ok: false, error: 'bad standing' };
    // A hand of Hearts is 0 to 26; a hand of Spades stays within a few hundred either way.
    if (!intIn(nsScore, -2000, 2000)) return { ok: false, error: 'bad score' };
    return {
      ok: true,
      value: { tester, name, day, number, imps: beaten + tied / 2, against: 'field', nsScore, contract: null, result: null, streak, game, beaten, tied, tables },
    };
  }
  // Cross-IMPs are in tenths (crossImps); one board is at most 24 IMPs either way.
  if (typeof imps !== 'number' || !Number.isFinite(imps) || Math.abs(imps) > 24) return { ok: false, error: 'bad imps' };
  if (against !== 'field' && against !== 'par') return { ok: false, error: 'bad against' };
  // The biggest Bridge score is 7NTxx+ vulnerable, 2980; doubled sets reach a bit past 7000.
  if (!intIn(nsScore, -8000, 8000)) return { ok: false, error: 'bad nsScore' };
  if (!shortOrNull(contract, 16) || !shortOrNull(result, 4)) return { ok: false, error: 'bad contract' };
  if ((contract === null) !== (result === null)) return { ok: false, error: 'bad contract' };
  const { play } = raw;
  if (play !== undefined && (typeof play !== 'string' || !PLAY_RE.test(play))) return { ok: false, error: 'bad play' };
  return {
    ok: true,
    value: { tester, name, day, number, imps: Math.round(imps * 10) / 10, against, nsScore, contract, result, streak, ...(play !== undefined ? { play } : {}) },
  };
}

/** May a result for `day` be posted on `nowMs`? Within a day ahead (time zones) and BACKFILL_DAYS behind. */
export function dayAcceptable(day: string, nowMs: number): boolean {
  if (!DAY_RE.test(day)) return false;
  const t = dayNumber(day) * DAY_MS;
  if (Number.isNaN(t)) return false;
  return t <= nowMs + DAY_MS && t >= nowMs - (BACKFILL_DAYS + 1) * DAY_MS;
}

/** One row of today's table. Only sent to someone who has played today. */
export interface TodayRow {
  readonly name: string;
  readonly imps: number;
  readonly against: 'field' | 'par';
  readonly nsScore: number;
  readonly contract: string | null;
  readonly result: string | null;
  /** A daily hand's row: field tables beaten, tied with, and in all (`nsScore` is the hand's score). */
  readonly beaten?: number;
  readonly tied?: number;
  readonly tables?: number;
  /** How this player bid and played the board (handRecord.ts), when their browser sent it. */
  readonly play?: string;
  readonly you?: true;
}

export interface WeekRow {
  readonly name: string;
  /** Total headline IMPs this week (one decimal); for a daily hand, tables beaten (a tie counts half). */
  readonly imps: number;
  readonly boards: number;
  readonly streak: number;
  readonly you?: true;
}

/** The board as one player sees it on one day. */
export interface LeagueStandings {
  readonly code: string;
  readonly name: string;
  readonly day: string;
  /** The daily hand these standings are for (absent: the Bridge board). */
  readonly game?: LeagueGame;
  /** Has the asking player posted `day`'s result? Until then, `today` is null and `played` only names. */
  readonly youPlayed: boolean;
  /** Names of who has played `day`, in the order they played. */
  readonly played: readonly string[];
  /** Members who have played this game some day but not `day` yet. */
  readonly waiting: readonly string[];
  /** `day`'s results, best first, or null until you have played. */
  readonly today: readonly TodayRow[] | null;
  /** The week's first day (Monday). */
  readonly weekStart: string;
  /** The week so far, most IMPs first. `day` itself is left out until you have played it. */
  readonly week: readonly WeekRow[];
}

/**
 * Work out the standings from a board's stored results. `entries` are the
 * board's results from `start` (the week's Monday) on, in any order; `me` is
 * the asking player's tester id.
 */
export function standings(
  code: string,
  meta: LeagueMeta,
  members: ReadonlyMap<string, LeagueMember>,
  all: readonly LeagueEntry[],
  day: string,
  start: string,
  me: string | null,
  game?: LeagueGame,
): LeagueStandings {
  // One game's results: a board's rows for the others are not this table's.
  const entries = all.filter((e) => e.game === game);
  const playerOf = (m: LeagueMember | undefined) => (m === undefined ? undefined : game === undefined ? (m.last === '' ? undefined : m) : m.games?.[game]);
  const todays = entries.filter((e) => e.day === day).sort((a, b) => a.ts - b.ts);
  const youPlayed = me !== null && todays.some((e) => e.tester === me);
  const nameOf = (tester: string, fallback: string) => members.get(tester)?.name ?? fallback;
  const you = (tester: string) => (tester === me ? { you: true as const } : {});
  const playedToday = new Set(todays.map((e) => e.tester));
  const totals = new Map<string, { imps: number; boards: number }>();
  for (const e of entries) {
    if (e.day < start || e.day > day || (e.day === day && !youPlayed)) continue;
    const t = totals.get(e.tester) ?? { imps: 0, boards: 0 };
    totals.set(e.tester, { imps: t.imps + e.imps, boards: t.boards + 1 });
  }
  const week = [...totals]
    .map(([tester, t]) => ({
      name: nameOf(tester, tester),
      imps: Math.round(t.imps * 10) / 10,
      boards: t.boards,
      streak: playerOf(members.get(tester))?.streak ?? 0,
      ...you(tester),
    }))
    .sort((a, b) => b.imps - a.imps || b.boards - a.boards || a.name.localeCompare(b.name));
  return {
    code,
    name: meta.name,
    day,
    ...(game !== undefined ? { game } : {}),
    youPlayed,
    played: todays.map((e) => nameOf(e.tester, e.name)),
    waiting: [...members]
      .filter(([tester, m]) => !playedToday.has(tester) && playerOf(m) !== undefined)
      .map(([, m]) => m.name)
      .sort((a, b) => a.localeCompare(b)),
    today: youPlayed
      ? todays
          .map((e) => ({
            name: nameOf(e.tester, e.name),
            imps: e.imps,
            against: e.against,
            nsScore: e.nsScore,
            contract: e.contract,
            result: e.result,
            ...(e.game !== undefined ? { beaten: e.beaten ?? 0, tied: e.tied ?? 0, tables: e.tables ?? 0 } : {}),
            ...(e.play !== undefined ? { play: e.play } : {}),
            ...you(e.tester),
          }))
          .sort((a, b) => b.imps - a.imps || b.nsScore - a.nsScore)
      : null,
    weekStart: start,
    week,
  };
}
