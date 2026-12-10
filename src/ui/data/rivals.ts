// Rivals with names (3.1 redesign step 6, "moments"): the bots you play keep their
// names from visit to visit, and each keeps a record against you, so a table
// of regulars builds up instead of four strangers every time. Saved in this
// browser only (localStorage), like the rest of the settings; nothing here
// touches game state.
//
// A record counts finished matches in which you were the one human and the
// bot was an opponent (a bot partner shares your result, so it is left out):
// a win when you finished ahead of it, a loss when it finished ahead of you.

import type { GameDef, SeatIndex } from '../../core/types.js';
import type { GameId } from './gameCatalog.js';
import { pickRandomBotNames } from './names.js';

const KEY = 'trystero:rivals:v1';

export interface Record3 {
  readonly wins: number;
  readonly losses: number;
  readonly ties: number;
}

interface Stored {
  readonly names?: readonly [string, string, string, string];
  readonly records?: Readonly<Record<string, Readonly<Partial<Record<GameId, Record3>>>>>;
  /** Your own finished matches, a game. */
  readonly mine?: Readonly<Partial<Record<GameId, Record3>>>;
}

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function load(): Stored {
  try {
    const raw = storage()?.getItem(KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed !== null && typeof parsed === 'object' ? (parsed as Stored) : {};
  } catch {
    return {};
  }
}

function save(s: Stored): void {
  try {
    storage()?.setItem(KEY, JSON.stringify(s));
  } catch {
    // Private mode or a full quota: rivals are a nicety, never an error.
  }
}

const isNames = (v: unknown): v is readonly [string, string, string, string] =>
  Array.isArray(v) && v.length === 4 && v.every((n) => typeof n === 'string' && n.length > 0) && new Set(v).size === 4;

/** The table's regulars: the names saved last time, or four new ones (saved). */
export function rivalNames(pick: () => readonly [string, string, string, string] = pickRandomBotNames): readonly [string, string, string, string] {
  const s = load();
  if (isNames(s.names)) return s.names;
  const names = pick();
  save({ ...s, names });
  return names;
}

/** New opponents: four fresh names (records stay with the old names). */
export function newRivals(pick: () => readonly [string, string, string, string] = pickRandomBotNames): readonly [string, string, string, string] {
  const names = pick();
  save({ ...load(), names });
  return names;
}

const ZERO: Record3 = { wins: 0, losses: 0, ties: 0 };

/** Your own record at one game: matches won, lost and tied as the one human. */
export function ownRecord(gameId: GameId): Record3 {
  return load().mine?.[gameId] ?? ZERO;
}

/** A bot's record against you: in one game, or across every game. */
export function recordAgainst(name: string, gameId?: GameId): Record3 {
  const byGame = load().records?.[name];
  if (!byGame) return ZERO;
  if (gameId) return byGame[gameId] ?? ZERO;
  return Object.values(byGame).reduce<Record3>(
    (a, r) => (r ? { wins: a.wins + r.wins, losses: a.losses + r.losses, ties: a.ties + r.ties } : a),
    ZERO,
  );
}

export interface FinishedMatch {
  readonly gameId: GameId;
  readonly def: GameDef;
  readonly playerNames: readonly string[];
  /** Strategy per seat ('human' for a person). */
  readonly seats: readonly string[];
  readonly scores: readonly number[];
  readonly winners: readonly number[] | null;
}

/** Add a finished match to the records. Does nothing unless exactly one human played. */
export function recordMatch(m: FinishedMatch): void {
  const humans = m.seats.map((s, i) => (s === 'human' ? i : -1)).filter((i) => i >= 0);
  if (humans.length !== 1) return;
  const me = humans[0] as SeatIndex;
  const pair = m.def.partnerships?.find((p) => p[0] === me || p[1] === me);
  const partner = pair ? (pair[0] === me ? pair[1] : pair[0]) : null;
  const seatCount = m.def.seatCount ?? 4;
  const better = (a: number, b: number) => (m.def.lowScoreWins ? a < b : a > b);
  const won = (s: number) => m.winners?.includes(s) === true;

  const s = load();
  const records: Record<string, Partial<Record<GameId, Record3>>> = { ...(s.records ?? {}) };
  for (let seat = 0; seat < seatCount; seat++) {
    if (seat === me || seat === partner || m.seats[seat] === 'human') continue;
    const name = m.playerNames[seat];
    if (!name) continue;
    const mine = m.scores[me] ?? 0;
    const theirs = m.scores[seat] ?? 0;
    const outcome =
      won(me) && !won(seat) ? 'wins' : won(seat) && !won(me) ? 'losses' : better(mine, theirs) ? 'wins' : better(theirs, mine) ? 'losses' : 'ties';
    const prev = records[name]?.[m.gameId] ?? ZERO;
    records[name] = { ...(records[name] ?? {}), [m.gameId]: { ...prev, [outcome]: prev[outcome] + 1 } };
  }
  const result = won(me) ? 'wins' : m.winners?.length ? 'losses' : 'ties';
  const mine = s.mine?.[m.gameId] ?? ZERO;
  save({ ...s, records, mine: { ...s.mine, [m.gameId]: { ...mine, [result]: mine[result] + 1 } } });
}

/** "3 wins, 2 losses" from your side; null before the first finished match. */
export function recordWords(r: Record3): string | null {
  const total = r.wins + r.losses + r.ties;
  if (total === 0) return null;
  const part = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  return [part(r.wins, 'win', 'wins'), part(r.losses, 'loss', 'losses'), ...(r.ties > 0 ? [part(r.ties, 'tie', 'ties')] : [])].join(', ');
}

/** A portrait colour for a name: one of a few night-friendly hues, stable per name. */
export function portraitHue(name: string): number {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.codePointAt(0)!) % 360;
  return h;
}
