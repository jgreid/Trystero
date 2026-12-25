// The daily Bridge board: one deal a day, the same for everyone. You sit South
// with three Strategist bots; the board is scored in IMPs against a field of
// nine bot tables that played the same deal (cross-IMPed, `crossImps`; the
// field is the same for everyone, seeded from the deal), and par (what perfect
// double-dummy bidding and play would make, from DDS) is shown beside it. Par
// alone judged the deal against perfection nobody plays; the field judges it
// the way a club does, against what other pairs actually did with the cards.
// Results saved before the field (2026-12-05) were scored against par and
// still read that way (`scoredAgainst` absent).
//
// Everything here is pure: the date's key, its seed, its board number (the
// 16-board cycle, so the dealer and vulnerability change day to day), the
// formatting of the result and the line to share. The page (DailyApp) does the
// playing and the storage.

import { dealHand, makeMatch } from '../../core/engine.js';
import type { Contract, HandState, MatchState, SeatIndex, Strain } from '../../core/types.js';
import { bridge } from '../../games/bridge.js';
import { mulberry32 } from '../../modules/prng.js';
import { crossImps, impsFromDiff } from '../../modules/scoring.js';
import type { FieldRow } from './fieldResults.js';
import { streakText, type Streak } from './dailyStreak.js';
import { sideSquares } from './dailyLink.js';

/** The first daily board; its number is #1. */
export const DAILY_LAUNCH = '2026-12-05';
const LAUNCH = Date.UTC(2026, 11, 5);
const DAY_MS = 86_400_000;

export { dailyKey } from './dailyStreak.js';

/** Whole days from the launch to `key` (0 on launch day). */
function dayIndex(key: string): number {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  return Math.round((Date.UTC(y, m - 1, d) - LAUNCH) / DAY_MS);
}

/** FNV-1a: a 32-bit seed from a string. */
function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export interface DailyDeal {
  readonly key: string;
  /** "#12": days since launch, counted from 1. */
  readonly number: number;
  /** Position in the 16-board cycle (sets the dealer and vulnerability). */
  readonly board: number;
  readonly seed: number;
  readonly match: MatchState;
  readonly hand: HandState;
}

/** The deal for a date: the same cards, dealer and vulnerability for everyone. */
export function dailyDeal(key: string): DailyDeal {
  const index = dayIndex(key);
  const board = (((index % 16) + 16) % 16) + 1;
  const seed = hash32(`trystero-daily-bridge:${key}`);
  // dealHand deals hand `handNumber + 1` from the seat left of `dealer`: set
  // both so board N has board N's dealer (seat (N-1) mod 4) and vulnerability.
  const match: MatchState = { ...makeMatch(bridge), handNumber: board - 1, dealer: ((board + 2) % 4) as SeatIndex };
  return { key, number: index + 1, board, seed, match, hand: dealHand(bridge, match, mulberry32(seed)) };
}

const STRAIN_SYM: Record<Strain, string> = { clubs: '♣', diamonds: '♦', hearts: '♥', spades: '♠', notrump: 'NT' };
const SEAT_LETTER = ['S', 'W', 'N', 'E'] as const;

export function contractText(c: Contract): string {
  const dbl = c.doubling === 'doubled' ? 'x' : c.doubling === 'redoubled' ? 'xx' : '';
  return `${c.level}${STRAIN_SYM[c.strain]}${dbl} by ${SEAT_LETTER[c.declarer]}`;
}

/** "made 4", "=", "+1", "−2": tricks against the contract, the way a scorecard writes it. */
export function resultText(c: Contract, declarerTricks: number): string {
  const over = declarerTricks - (6 + c.level);
  return over === 0 ? '=' : over > 0 ? `+${over}` : `−${-over}`;
}

const DDS_STRAIN: Record<string, string> = { S: '♠', H: '♥', D: '♦', C: '♣', N: 'NT' };
const DDS_SIDE: Record<string, string> = { NS: 'N-S', EW: 'E-W', N: 'N', S: 'S', E: 'E', W: 'W' };

/** A DDS par contract ("4S*-EW-2", "3C-EW+1") in words ("4♠x by E-W −2"). */
export function parContractText(dds: string): string {
  const m = /^(\d)([SHDCN])(\*?)-(NS|EW|N|S|E|W)([+-]\d+)?$/.exec(dds);
  if (!m) return dds;
  const [, level, strain, dbl, side, delta] = m;
  const tail = delta === undefined ? '' : delta.startsWith('-') ? ` −${delta.slice(1)}` : ` ${delta}`;
  return `${level}${DDS_STRAIN[strain!]}${dbl ? 'x' : ''} by ${DDS_SIDE[side!]}${tail}`;
}

/** North-South's score from a scored hand (South and North are one side). */
export function nsScoreOf(state: HandState): number {
  if (state.phase.kind !== 'scoring') return 0;
  const s = state.phase.result.raw;
  return (s[0] ?? 0) - (s[1] ?? 0);
}

/** IMPs for North-South against par: positive when you beat it. */
export function impsVsPar(nsScore: number, parNs: number): number {
  const diff = nsScore - parNs;
  return Math.sign(diff) * impsFromDiff(diff);
}

/** IMPs for North-South against the field's N-S results, cross-IMPed (tenths). */
export function impsVsField(nsScore: number, field: readonly FieldRow[]): number {
  return crossImps(
    nsScore,
    field.map((t) => t.result),
  );
}

/** One word for the day, so the share line reads at a glance. */
export function verdict(imps: number, against: 'par' | 'field' = 'par'): string {
  const what = against === 'field' ? 'the field' : 'par';
  if (imps >= 3) return `beat ${what}`;
  if (imps > 0) return `edged ${what}`;
  if (imps === 0) return `matched ${what}`;
  if (imps >= -2) return `just under ${what}`;
  return `under ${what}`;
}

export interface DailyResult {
  readonly key: string;
  readonly number: number;
  /** null: passed out. */
  readonly contract: string | null;
  readonly result: string | null;
  readonly nsScore: number;
  readonly parNs: number;
  readonly parContracts: readonly string[];
  /** The headline IMPs: against the field when `scoredAgainst` is 'field', else against par. */
  readonly imps: number;
  /** Absent: a result saved before the field, scored against par. */
  readonly scoredAgainst?: 'field' | 'par';
  /** IMPs against par (only when the headline is the field's). */
  readonly parImps?: number;
  /** The field's tables, N-S results (only when scored against the field). */
  readonly field?: readonly FieldRow[];
  /** How the board was bid and played (wire/handRecord.ts), kept since 5.1 so a friend's play can be set beside it. */
  readonly play?: string;
  /** The tricks in order, '1' where the player's side won (dailyLink.ts), kept since 5.2 for the share text's squares. */
  readonly tricks?: string;
}

/** The result in the field's words ("1NT by W, 10 tricks"), so the player's line and the other tables' read alike. */
export function playedText(r: Pick<DailyResult, 'contract' | 'result'>): string {
  if (r.contract === null) return 'Passed out';
  const over = r.result === null || r.result === '=' ? 0 : r.result.startsWith('−') ? -Number(r.result.slice(1)) : Number(r.result);
  return `${r.contract}, ${6 + Number(r.contract[0]) + over} tricks`;
}

/** The IMPs against par in words, beside par's own score: "2 IMPs under par", "level with par". */
export function parWords(imps: number): string {
  if (imps === 0) return 'level with par';
  return `${Math.abs(imps)} IMP${Math.abs(imps) === 1 ? '' : 's'} ${imps > 0 ? 'over' : 'under'} par`;
}

/** What the headline IMPs are against. */
export const againstOf = (r: DailyResult): 'field' | 'par' => r.scoredAgainst ?? 'par';

/** Plural-aware "IMPs" with the sign: "+2.3 IMPs", "−1 IMP". */
export function impsText(imps: number): string {
  return `${signed(imps)} IMP${Math.abs(imps) === 1 ? '' : 's'}`;
}

const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

/**
 * The text to paste in a group chat. It says how the board went against the
 * field and how many tricks fell which way, and nothing a friend who has not
 * played could use: no contract, no declarer, no score, no card (the contract
 * was in it until 5.2, and told the next player what to bid). The link deals
 * this board whenever it is opened. A streak of two days or more rides along.
 */
export function shareLine(r: DailyResult, url: string, streak?: Streak): string {
  const how = againstOf(r) === 'field' ? `${impsText(r.imps)} vs the field` : `${impsText(r.imps)} vs par`;
  const squares = sideSquares(r.tricks);
  const lines = [`Trystero bridge #${r.number}: ${how} (${verdict(r.imps, againstOf(r))})`];
  if (squares !== '') lines.push(`${squares} ${[...squares].filter((c) => c === '🟩').length} tricks`);
  if (streak !== undefined && streak.current >= 2) lines.push(`${streakText(streak)}.`);
  lines.push(`Same deal: ${url}`);
  return lines.join('\n');
}

export { signed as signedScore };
