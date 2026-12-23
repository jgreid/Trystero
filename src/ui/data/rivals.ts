// Rivals with names (3.1 redesign step 6, "moments"): the bots you play keep their
// names from visit to visit, and each keeps a record against you, so a table
// of regulars builds up instead of four strangers every time. Saved in this
// browser only (localStorage), like the rest of the settings; nothing here
// touches game state.
//
// A record counts finished matches in which you were the one human and the
// bot was an opponent (a bot partner shares your result, so it is left out):
// a win when you finished ahead of it, a loss when it finished ahead of you.
//
// Rivalries (4.9): each record also keeps its run, the matches in a row that
// have gone one way, so the record can say more than a count: who leads, who
// has won the last three, and the one thing a finished match changed between
// you and a regular (`rivalryMoment`). The home page names the one score there
// is to settle (`scoreToSettle`).

import type { GameDef, SeatIndex } from '../../core/types.js';
import type { GameId } from './gameCatalog.js';
import { pickRandomBotNames } from './names.js';

const KEY = 'trystero:rivals:v1';

export interface Record3 {
  readonly wins: number;
  readonly losses: number;
  readonly ties: number;
  /** The run in hand: matches in a row you have won (positive) or lost (negative); a tie ends it. Absent on records kept before 4.9. */
  readonly run?: number;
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

/** A record with one more decided match on it: what the match-end screen shows before the match is filed. */
export const matchRecord = (r: Record3, won: boolean): Record3 => (won ? { ...r, wins: r.wins + 1 } : { ...r, losses: r.losses + 1 });

export interface FinishedMatch {
  readonly gameId: GameId;
  readonly def: GameDef;
  readonly playerNames: readonly string[];
  /** Strategy per seat ('human' for a person). */
  readonly seats: readonly string[];
  readonly scores: readonly number[];
  readonly winners: readonly number[] | null;
}

type Outcome = 'wins' | 'losses' | 'ties';

/** How the one human finished against each bot opponent (a bot partner shares your result, so it is left out). */
function outcomes(m: FinishedMatch): { me: SeatIndex; faced: readonly { name: string; outcome: Outcome }[] } | null {
  const humans = m.seats.map((s, i) => (s === 'human' ? i : -1)).filter((i) => i >= 0);
  if (humans.length !== 1) return null;
  const me = humans[0] as SeatIndex;
  const pair = m.def.partnerships?.find((p) => p[0] === me || p[1] === me);
  const partner = pair ? (pair[0] === me ? pair[1] : pair[0]) : null;
  const seatCount = m.def.seatCount ?? 4;
  const better = (a: number, b: number) => (m.def.lowScoreWins ? a < b : a > b);
  const won = (s: number) => m.winners?.includes(s) === true;
  const faced: { name: string; outcome: Outcome }[] = [];
  for (let seat = 0; seat < seatCount; seat++) {
    if (seat === me || seat === partner || m.seats[seat] === 'human') continue;
    const name = m.playerNames[seat];
    if (!name) continue;
    const mine = m.scores[me] ?? 0;
    const theirs = m.scores[seat] ?? 0;
    faced.push({
      name,
      outcome: won(me) && !won(seat) ? 'wins' : won(seat) && !won(me) ? 'losses' : better(mine, theirs) ? 'wins' : better(theirs, mine) ? 'losses' : 'ties',
    });
  }
  return { me, faced };
}

/** A record with one more match on it, its run moved on. */
function withOutcome(r: Record3, outcome: Outcome): Record3 {
  const run = r.run ?? 0;
  return {
    ...r,
    [outcome]: r[outcome] + 1,
    run: outcome === 'ties' ? 0 : outcome === 'wins' ? Math.max(run, 0) + 1 : Math.min(run, 0) - 1,
  };
}

/** Your record against `name` at this game with this match counted (read before the match is filed); unchanged if you did not face it. */
export function recordWith(m: FinishedMatch, name: string): Record3 {
  const before = recordAgainst(name, m.gameId);
  const faced = outcomes(m)?.faced.find((f) => f.name === name);
  return faced ? withOutcome(before, faced.outcome) : before;
}

/** Add a finished match to the records. Does nothing unless exactly one human played. */
export function recordMatch(m: FinishedMatch): void {
  const o = outcomes(m);
  if (!o) return;
  const s = load();
  const records: Record<string, Partial<Record<GameId, Record3>>> = { ...(s.records ?? {}) };
  for (const { name, outcome } of o.faced) {
    records[name] = { ...(records[name] ?? {}), [m.gameId]: withOutcome(records[name]?.[m.gameId] ?? ZERO, outcome) };
  }
  const result = m.winners?.includes(o.me) === true ? 'wins' : m.winners?.length ? 'losses' : 'ties';
  const mine = s.mine?.[m.gameId] ?? ZERO;
  save({ ...s, records, mine: { ...s.mine, [m.gameId]: { ...mine, [result]: mine[result] + 1 } } });
}

/**
 * Where you and one regular stand at a game, from your side: "You lead 5–3 · you won the last 2",
 * "Katje leads 4–2 · you lost the last 3", "Level at 3 all". Null before the first decided match.
 */
export function rivalryWords(name: string, r: Record3): string | null {
  if (r.wins + r.losses === 0) return recordWords(r);
  const run = r.run ?? 0;
  const stand = r.wins === r.losses ? `Level at ${r.wins} all` : r.wins > r.losses ? `You lead ${r.wins}–${r.losses}` : `${name} leads ${r.losses}–${r.wins}`;
  const tied = r.ties > 0 ? ` · ${r.ties} tied` : '';
  const last = run >= 2 ? ` · you won the last ${run}` : run <= -2 ? ` · you lost the last ${-run}` : '';
  return stand + tied + last;
}

/**
 * The one thing a finished match changed between you and a regular, for the match-end screen
 * (read before the match is filed): a first win, a run ended, the lead changing hands, a run
 * of three. Null when nothing did; a first meeting is not news.
 */
export function rivalryMoment(m: FinishedMatch): string | null {
  const o = outcomes(m);
  if (!o) return null;
  let best: { weight: number; met: number; text: string } | null = null;
  for (const { name, outcome } of o.faced) {
    if (outcome === 'ties') continue;
    const b = recordAgainst(name, m.gameId);
    const a = withOutcome(b, outcome);
    const met = b.wins + b.losses;
    const was = b.run ?? 0;
    const now = a.run ?? 0;
    const won = outcome === 'wins';
    let weight = 0;
    let text = '';
    if (won && b.wins === 0 && b.losses > 0) [weight, text] = [5, `Your first win over ${name}${b.losses > 1 ? `, after ${b.losses} losses` : ''}.`];
    else if (!won && b.losses === 0 && b.wins > 1) [weight, text] = [5, `${name}'s first win over you, after ${b.wins} losses.`];
    else if (won && was <= -2) [weight, text] = [4, `That ends ${name}'s run of ${-was} over you.`];
    else if (!won && was >= 3) [weight, text] = [4, `${name} ends your run of ${was}.`];
    else if (met > 0 && a.wins === a.losses) [weight, text] = [3, won ? `You are level with ${name} at ${a.wins} all.` : `${name} draws level with you at ${a.wins} all.`];
    else if (met > 0 && b.wins === b.losses) [weight, text] = [3, won ? `You lead ${name} ${a.wins}–${a.losses} now.` : `${name} leads you ${a.losses}–${a.wins} now.`];
    else if (now >= 3) [weight, text] = [2, `That is ${now} in a row over ${name}.`];
    else if (now <= -3) [weight, text] = [2, `${name} has beaten you ${-now} in a row.`];
    if (weight > 0 && (best === null || weight > best.weight || (weight === best.weight && met > best.met))) best = { weight, met, text };
  }
  return best?.text ?? null;
}

/**
 * The one score there is to settle with tonight's regulars, for the home page: the game where
 * one of them has beaten you most often in a row (two or more), else the longest series that
 * stands level. Null when there is neither.
 */
export function scoreToSettle(): { readonly gameId: GameId; readonly words: string } | null {
  const s = load();
  let best: { gameId: GameId; words: string; weight: number } | null = null;
  for (const name of isNames(s.names) ? s.names : []) {
    for (const [gameId, r] of Object.entries(s.records?.[name] ?? {}) as [GameId, Record3][]) {
      const run = r.run ?? 0;
      const weight = run <= -2 ? 1000 - run : r.wins === r.losses && r.wins >= 2 ? r.wins : 0;
      if (weight > (best?.weight ?? 0)) {
        best = { gameId, weight, words: run <= -2 ? `${name} has beaten you ${-run} in a row` : `You and ${name} are level at ${r.wins} all` };
      }
    }
  }
  return best && { gameId: best.gameId, words: best.words };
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
