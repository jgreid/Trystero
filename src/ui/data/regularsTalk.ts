// Claude-powered regulars, the browser's side (src/wire/regulars.ts has the
// shapes; the Worker makes the call). Off unless the player turns it on
// (Settings → Bots), because it sends facts about a match to a server, which
// playing alone otherwise never does.
//
// What a regular remembers about the player is the PLAYER'S: a notebook of a
// few lines per regular, kept in this browser (`trystero:regulars:v1`, so
// Settings → Save carries it) and sent with a request so the regular can
// rewrite it. No server keeps it. The seat card shows it, with Forget.
//
// One call a match, at its end: the regular who had most to do with the result
// has the last word, rewrites its notebook and leaves two greetings, one of
// which it says the next time the player sits down (no network needed then).
//
// The Claude seat, a novelty at Hearts: the seat's ordinary bot chooses a
// card, then Claude is shown that seat's own view (its hand, the cards played,
// the scores; never another hand) and may choose a different legal card.
// Pure except for localStorage and fetch; no React.

import { REGULARS_KEY } from './coachName.js';
import type { Card, GameDef, HandState, SeatIndex } from '../../core/types.js';
import {
  CLAUDE_SEAT_NAME,
  MAX_HAND_LINES,
  MAX_HAND_LINE_LENGTH,
  MAX_NOTES,
  isClaudeSeatGame,
  isRegularGame,
  parseMatchReply,
  MAX_LINE_LENGTH,
  plainLine,
  type MatchReply,
  type MatchRequest,
  type MatchStanding,
  type SeatRequest,
  type SeatTrick,
} from '../../wire/regulars.js';

const KEY = REGULARS_KEY;
/** Back within this many days, a regular says its "soon" greeting. */
export const SOON_DAYS = 5;
/** How long a greeting stays on the table, in ms: it is longer than a quip and the readers are not in a hurry. */
export const GREETING_MS = 12_000;

export interface RegularMemory {
  /** The notebook: what this regular remembers about the player. */
  readonly notes: readonly string[];
  /** The greetings waiting to be said, once. */
  readonly soon?: string;
  readonly later?: string;
  /** The local day of the last match this regular spoke about (YYYY-MM-DD). */
  readonly last?: string;
  /** Its closing line that day, sent back so the next one is not the same line again. */
  readonly said?: string;
}

interface Stored {
  readonly regulars?: Readonly<Record<string, RegularMemory>>;
  /** The last match a regular was asked about, so a reload on its result screen does not ask again. */
  readonly asked?: string;
  /** The regular who is this player's Coach: the first to sit in the Coach's chair, then the same one at every game. */
  readonly coach?: string;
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
    // Private mode or a full quota: a regular's memory is a nicety, never an error.
  }
}

/** A stored memory read defensively: a restored backup or an older build may hold anything. */
function memoryOf(s: Stored, name: string): RegularMemory {
  const m = s.regulars?.[name];
  if (m === null || typeof m !== 'object') return { notes: [] };
  const notes = Array.isArray(m.notes) ? m.notes.filter((n): n is string => typeof n === 'string').slice(0, MAX_NOTES) : [];
  return {
    notes,
    ...(typeof m.soon === 'string' ? { soon: m.soon } : {}),
    ...(typeof m.later === 'string' ? { later: m.later } : {}),
    ...(typeof m.last === 'string' ? { last: m.last } : {}),
    ...(typeof m.said === 'string' && plainLine(m.said, MAX_LINE_LENGTH) === m.said ? { said: m.said } : {}),
  };
}

function put(name: string, m: RegularMemory | null): void {
  const s = load();
  const regulars = { ...(s.regulars ?? {}) };
  if (m === null) delete regulars[name];
  else regulars[name] = m;
  save({ ...s, regulars });
}

/** What `name` remembers about the player; empty before its first match with the feature on. */
export function notebookOf(name: string): readonly string[] {
  return memoryOf(load(), name).notes;
}

/** Forget one line of a regular's notebook, or (index null) everything it holds: its notes and the greeting it had ready. */
export function forget(name: string, index: number | null): void {
  const m = memoryOf(load(), name);
  if (index === null) return put(name, null);
  // A greeting may lean on the line being forgotten, so it goes too.
  put(name, { notes: m.notes.filter((_, i) => i !== index), ...(m.last !== undefined ? { last: m.last } : {}) });
}

/** The local date as YYYY-MM-DD. */
export function localDay(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/** Whole days from one YYYY-MM-DD to another; null when either is not a date. */
export function daysBetween(from: string, to: string): number | null {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

/** Keep a regular's reply: its notebook and the greetings for next time. */
export function keepReply(name: string, reply: MatchReply, day: string): void {
  put(name, { notes: reply.notes, soon: reply.soon, later: reply.later, last: day, said: reply.closing });
}

/**
 * The greeting one of the regulars at the table has ready, and whose it is:
 * the one who spoke most recently. Saying it uses it up. Null when nobody has
 * one (the feature is off, or these regulars have not finished a match yet).
 */
export function takeGreeting(names: readonly (string | null)[], today: string = localDay()): { readonly seat: number; readonly text: string } | null {
  const s = load();
  let best: { seat: number; name: string; m: RegularMemory } | null = null;
  names.forEach((name, seat) => {
    if (name === null) return;
    const m = memoryOf(s, name);
    if (m.soon === undefined || m.later === undefined) return;
    if (best === null || (m.last ?? '') > (best.m.last ?? '')) best = { seat, name, m };
  });
  if (best === null) return null;
  const { seat, name, m } = best as { seat: number; name: string; m: RegularMemory };
  const away = m.last !== undefined ? daysBetween(m.last, today) : null;
  const text = plainLine(away !== null && away <= SOON_DAYS ? m.soon : m.later, 400);
  put(name, { notes: m.notes, ...(m.last !== undefined ? { last: m.last } : {}), ...(m.said !== undefined ? { said: m.said } : {}) });
  return text === null ? null : { seat, text };
}

/** True the first time it is asked about a match, false after: a reload on the result screen asks nobody twice. */
export function firstAsk(matchKey: string): boolean {
  const s = load();
  if (s.asked === matchKey) return false;
  save({ ...s, asked: matchKey });
  return true;
}

// ─── The facts of a match ──────────────────────────────────────────────────

const signed = (n: number): string => (n > 0 ? `+${n}` : `${n}`);

/**
 * One finished hand in a line, from what every player at the table saw: each
 * seat's score for the hand, and at Hearts who took the queen of spades or
 * shot the moon, at Spades each bid and the tricks taken.
 */
export function handLine(def: GameDef, hand: HandState, names: readonly string[], viewerSeat: SeatIndex): string | null {
  if (hand.phase.kind !== 'scoring') return null;
  const seatCount = def.seatCount ?? 4;
  const scores = hand.phase.result.handScores;
  const tricks = new Array<number>(seatCount).fill(0);
  const hearts = new Array<number>(seatCount).fill(0);
  let queen: number | null = null;
  for (const t of hand.completedTricks) {
    tricks[t.winner] = (tricks[t.winner] ?? 0) + 1;
    for (const p of t.plays) {
      if (p.card.suit === 'hearts') hearts[t.winner] = (hearts[t.winner] ?? 0) + 1;
      if (p.card.suit === 'spades' && p.card.rank === 12) queen = t.winner;
    }
  }
  const parts: string[] = [];
  for (let seat = 0; seat < seatCount; seat++) {
    const name = seat === viewerSeat ? 'You' : (names[seat] ?? '');
    if (name === '') continue;
    const bits: string[] = [];
    if (def.id === 'spades') {
      const bid = hand.bids[seat];
      if (bid !== null && bid !== undefined) bits.push(bid === 0 ? 'bid nil' : `bid ${bid}`);
      bits.push(`took ${tricks[seat] ?? 0}`);
    }
    if (def.id === 'hearts') {
      if (queen === seat && (hearts[seat] ?? 0) === 13) bits.push('shot the moon');
      else if (queen === seat) bits.push('took the queen of spades');
    }
    bits.push(signed(scores[seat] ?? 0));
    parts.push(`${name}: ${bits.join(', ')}`);
  }
  const seen = [goodPlays(def, hand, viewerSeat), misplays(def, hand, viewerSeat)].filter((s) => s !== '').join(' ');
  return plainLine(`Hand ${hand.handNumber}. ${parts.join('. ')}.${seen === '' ? '' : ` ${seen}`}`, MAX_HAND_LINE_LENGTH);
}

/**
 * What the Coach may praise: plays of the player's that the cards show were
 * a choice and a sound one. Counted like `misplays`, from the tricks:
 *  - Hearts: following suit, the player stayed under a trick with points in
 *    it while holding a card of the suit that would have won it; and the
 *    queen of spades played onto a trick another player took.
 *  - Spades: void in the suit led, the player trumped and won a trick an
 *    opponent was winning.
 * Nothing in a Hearts hand where the player shot the moon (the Coach is told that instead).
 */
export function goodPlays(def: GameDef, hand: HandState, me: SeatIndex): string {
  if (def.id !== 'hearts' && def.id !== 'spades') return '';
  const pair = def.partnerships?.find((p) => p[0] === me || p[1] === me);
  const partner = pair ? (pair[0] === me ? pair[1] : pair[0]) : null;
  const tricks = hand.completedTricks;
  const points = (c: Card) => c.suit === 'hearts' || (c.suit === 'spades' && c.rank === 12);
  let ducked = 0;
  let gaveQueen = false;
  let ruffed = 0;
  let pointsTaken = 0;
  tricks.forEach((t, i) => {
    const at = t.plays.findIndex((p) => p.seat === me);
    if (at < 0) return;
    const card = t.plays[at]!.card;
    const lead = t.plays[0]!.card.suit;
    if (def.id === 'hearts') {
      if (t.winner === me) pointsTaken += t.plays.reduce((a, p) => a + (p.card.suit === 'hearts' ? 1 : p.card.suit === 'spades' && p.card.rank === 12 ? 13 : 0), 0);
      if (t.winner === me) return;
      if (card.suit === 'spades' && card.rank === 12) gaveQueen = true;
      if (at === 0 || card.suit !== lead || !t.plays.some((p) => points(p.card))) return;
      const top = Math.max(...t.plays.filter((p) => p.card.suit === lead).map((p) => p.card.rank));
      const later = tricks.slice(i + 1).flatMap((x) => x.plays.filter((p) => p.seat === me).map((p) => p.card));
      if (later.some((c) => c.suit === lead && c.rank > top)) ducked++;
    } else {
      if (at === 0 || card.suit !== 'spades' || lead === 'spades' || t.winner !== me) return;
      const before = t.plays.slice(0, at);
      const spade = before.filter((p) => p.card.suit === 'spades');
      const pool = spade.length > 0 ? spade : before.filter((p) => p.card.suit === lead);
      const ahead = pool.reduce((a, b) => (b.card.rank > a.card.rank ? b : a));
      if (ahead.seat !== partner) ruffed++;
    }
  });
  if (def.id === 'hearts' && pointsTaken === 26) return '';
  const said: string[] = [];
  if (ducked > 0) said.push(`You ducked ${ducked === 1 ? 'a point trick' : `${ducked} point tricks`} you could have won.`);
  if (gaveQueen) said.push('You put the queen of spades on another player.');
  if (ruffed > 0) said.push(`You trumped ${ruffed === 1 ? 'a trick' : `${ruffed} tricks`} an opponent was winning.`);
  return said.join(' ');
}

/**
 * The match in one line, counted from the hand lines above so the Coach
 * never has to add up: how often the queen of spades and the avoidable
 * point tricks came the player's way at Hearts; the player's own bids kept,
 * missed and overshot at Spades. Null when the lines hold nothing to count.
 */
export function matchSummary(gameId: string, hands: readonly string[]): string | null {
  const count = (m: RegExpMatchArray | null) => (m === null ? 0 : m[1] === undefined ? 1 : Number(m[1]));
  if (gameId === 'hearts') {
    let queens = 0;
    let moons = 0;
    let avoidable = 0;
    let ducked = 0;
    for (const h of hands) {
      // Jeff, 2026-12-27: the fact is "never got points from taking the queen". A moon is written "shot the
      // moon" on the hand line: the queen was taken there, on purpose and at no cost, so it is told apart.
      if (h.includes('You: shot the moon')) moons++;
      if (h.includes('You: took the queen of spades')) queens++;
      avoidable += count(h.match(/You took (?:a trick|(\d+) tricks) with points/));
      ducked += count(h.match(/You ducked (?:a point trick|(\d+) point tricks)/));
    }
    return plainLine(`Over the match: the queen of spades cost you points in ${queens} of ${hands.length} hands, you took ${avoidable} point trick${avoidable === 1 ? '' : 's'} you could have ducked, and ducked ${ducked} you could have won.${moons > 0 ? ` You shot the moon in ${moons}, taking the queen at no cost.` : ''}`, MAX_HAND_LINE_LENGTH);
  }
  if (gameId === 'spades') {
    let bids = 0;
    let made = 0;
    let short = 0;
    let over = 0;
    for (const h of hands) {
      const m = h.match(/You: bid (nil|\d+), took (\d+)/);
      if (m === null) continue;
      bids++;
      const bid = m[1] === 'nil' ? 0 : Number(m[1]);
      const took = Number(m[2]);
      if (bid === 0 ? took > 0 : took < bid) short++;
      else made++;
      if (bid > 0 && took >= bid + 2) over++;
    }
    if (bids === 0) return null;
    return plainLine(`Over the match: you made your own bid in ${made} of ${bids} hands and missed it in ${short}; in ${over} you took two or more tricks over it.`, MAX_HAND_LINE_LENGTH);
  }
  return null;
}

/**
 * What the Coach may speak of: plays of the player's that the cards themselves
 * show were avoidable. Counted here from the tricks, never judged by the
 * model. Two, each certain from public cards plus the player's own:
 *  - Hearts: following suit, the player beat the card that was winning and
 *    took a trick with points in it while holding a card of the suit that
 *    would have lost (not counted in a hand where the player shot the moon).
 *  - Spades: void in the suit led, the player trumped a trick their partner
 *    was winning while holding a card that was not a spade.
 * The player's hand at a trick is the cards they played from it on.
 */
export function misplays(def: GameDef, hand: HandState, me: SeatIndex): string {
  if (def.id !== 'hearts' && def.id !== 'spades') return '';
  const pair = def.partnerships?.find((p) => p[0] === me || p[1] === me);
  const partner = pair ? (pair[0] === me ? pair[1] : pair[0]) : null;
  const tricks = hand.completedTricks;
  const points = (c: Card) => c.suit === 'hearts' || (c.suit === 'spades' && c.rank === 12);
  const mine = (from: number): Card[] => tricks.slice(from).flatMap((t) => t.plays.filter((p) => p.seat === me).map((p) => p.card));
  let took = 0;
  let trumped = 0;
  let heartsTaken = 0;
  let queenTaken = false;
  tricks.forEach((t, i) => {
    const at = t.plays.findIndex((p) => p.seat === me);
    if (at <= 0) return; // not in the trick, or led it
    const card = t.plays[at]!.card;
    const lead = t.plays[0]!.card.suit;
    const before = t.plays.slice(0, at);
    const later = mine(i + 1);
    if (def.id === 'hearts') {
      if (t.winner === me) {
        heartsTaken += t.plays.filter((p) => p.card.suit === 'hearts').length;
        if (t.plays.some((p) => p.card.suit === 'spades' && p.card.rank === 12)) queenTaken = true;
      }
      if (t.winner !== me || card.suit !== lead || !t.plays.some((p) => points(p.card))) return;
      const winning = Math.max(...before.filter((p) => p.card.suit === lead).map((p) => p.card.rank));
      if (later.some((c) => c.suit === lead && c.rank < winning)) took++;
    } else {
      if (partner === null || card.suit !== 'spades' || lead === 'spades') return;
      // Who was winning when the player's turn came: the best spade so far, else the best card of the suit led.
      const spade = before.filter((p) => p.card.suit === 'spades');
      const pool = spade.length > 0 ? spade : before.filter((p) => p.card.suit === lead);
      const ahead = pool.reduce((a, b) => (b.card.rank > a.card.rank ? b : a));
      if (ahead.seat === partner && later.some((c) => c.suit !== 'spades')) trumped++;
    }
  });
  if (def.id === 'hearts' && heartsTaken === 13 && queenTaken) return '';
  const n = (count: number) => (count === 1 ? 'a trick' : `${count} tricks`);
  if (took > 0) return `You took ${n(took)} with points while holding a lower card that ducks.`;
  if (trumped > 0) return `You trumped ${n(trumped)} your partner was winning, with a side card in hand.`;
  return '';
}

/** A hand known only by its scores (one played before a reload). */
export function scoreLine(handNumber: number, handScores: readonly number[], names: readonly string[], viewerSeat: SeatIndex): string | null {
  const parts = handScores.map((s, seat) => `${seat === viewerSeat ? 'You' : (names[seat] ?? '')}: ${signed(s)}`);
  return plainLine(`Hand ${handNumber}. ${parts.join('. ')}.`, MAX_HAND_LINE_LENGTH);
}

export interface FinishedTable {
  readonly def: GameDef;
  readonly playerNames: readonly string[];
  /** Strategy per seat ('human' for a person). */
  readonly seats: readonly string[];
  readonly scores: readonly number[];
  readonly winners: readonly number[] | null;
  /** The player's Coach, once one is known (kept in this browser). */
  readonly coachName?: string;
}

/**
 * The regular who gets the last word: the Coach, or the opponent who won or
 * finished best (see below). Null unless exactly one person played, and never the
 * Claude seat (it has no notebook).
 */
export function speakerOf(t: FinishedTable): { readonly me: SeatIndex; readonly seat: SeatIndex; readonly standing: readonly MatchStanding[]; readonly coach: boolean } | null {
  const humans = t.seats.map((s, i) => (s === 'human' ? i : -1)).filter((i) => i >= 0);
  if (humans.length !== 1) return null;
  const me = humans[0] as SeatIndex;
  const pair = t.def.partnerships?.find((p) => p[0] === me || p[1] === me);
  const partner = pair ? (pair[0] === me ? pair[1] : pair[0]) : null;
  const seatCount = t.def.seatCount ?? 4;
  const won = (s: number) => t.winners?.includes(s) === true;
  const better = (a: number, b: number) => (t.def.lowScoreWins ? a < b : a > b);
  const standing: MatchStanding[] = [];
  let best: SeatIndex | null = null;
  for (let seat = 0; seat < seatCount; seat++) {
    const name = t.playerNames[seat];
    if (name === undefined || name === '') continue;
    const score = t.scores[seat] ?? 0;
    if (seat === me) {
      standing.push({ name: 'You', role: 'you', score, won: won(seat) });
      continue;
    }
    // The Claude seat is at the table but outside the cast: it is left out of the telling.
    if (name === CLAUDE_SEAT_NAME) continue;
    standing.push({ name, role: seat === partner ? 'partner' : 'opponent', score, won: won(seat) });
    if (seat === partner) continue;
    if (best === null || (won(seat) && !won(best)) || (won(seat) === won(best) && better(score, t.scores[best] ?? 0))) best = seat as SeatIndex;
  }
  // The Coach (wire/regulars.ts COACH) is one regular: the one this player already has, wherever it sits
  // tonight; failing that, whoever is in the Coach's chair (the partner, or the regular across the table).
  // It has the last word after every night the player did not win, and after about half of those they
  // did: the other half belongs to the best of the beaten. Which half is read off the two final scores (the player's and that regular's), so
  // a reload asks the same regular.
  const seated = (seat: number) => seat !== me && standing.some((s) => s.name === t.playerNames[seat] && s.role !== 'you');
  const known = t.coachName === undefined ? -1 : t.playerNames.findIndex((n, seat) => n === t.coachName && seated(seat));
  const across = partner ?? (me + Math.floor(seatCount / 2)) % seatCount;
  const coach = known >= 0 ? (known as SeatIndex) : seated(across) ? (across as SeatIndex) : null;
  const coachTurn = !won(me) || (Math.abs(t.scores[me] ?? 0) + Math.abs(best === null ? 0 : (t.scores[best] ?? 0))) % 2 === 0;
  if (coach !== null && (coachTurn || best === null)) return { me, seat: coach, standing, coach: true };
  return best === null ? null : { me, seat: best, standing, coach: best === coach };
}

export interface MatchAsk extends FinishedTable {
  readonly gameId: string;
  /** A line a hand, oldest first (handLine / scoreLine). */
  readonly hands: readonly string[];
  /** The player's record against the speaker at this game, this match included. */
  readonly record: (name: string) => { readonly wins: number; readonly losses: number; readonly ties: number };
  readonly today?: string;
}

/** The request for a finished match, and who speaks; null when no regular should (wrong game, no single player, no hands). */
export function matchRequest(a: MatchAsk): { readonly seat: SeatIndex; readonly request: MatchRequest } | null {
  if (!isRegularGame(a.gameId)) return null;
  const stored = load();
  const who = speakerOf(stored.coach !== undefined && a.coachName === undefined ? { ...a, coachName: stored.coach } : a);
  if (who === null || a.hands.length === 0) return null;
  const regular = a.playerNames[who.seat] ?? '';
  // The first regular to speak as the Coach is this player's Coach from then on.
  if (who.coach && stored.coach !== regular) save({ ...stored, coach: regular });
  const today = a.today ?? localDay();
  const memory = memoryOf(load(), regular);
  const record = a.record(regular);
  const summary = matchSummary(a.gameId, a.hands.slice(-(MAX_HAND_LINES - 1)));
  return {
    seat: who.seat,
    request: {
      game: a.gameId,
      regular,
      day: today,
      daysSince: memory.last !== undefined ? daysBetween(memory.last, today) : null,
      record: { wins: record.wins, losses: record.losses, ties: record.ties },
      standing: who.standing,
      hands: [...a.hands.slice(-(MAX_HAND_LINES - 1)), ...(summary === null ? [] : [summary])],
      notes: memory.notes,
      ...(who.coach ? { coach: true as const } : {}),
      ...(memory.said !== undefined ? { said: memory.said } : {}),
    },
  };
}

// ─── The wire ──────────────────────────────────────────────────────────────

/**
 * The regulars' routes, beside the Worker's feedback route (`feedbackEndpoint(lobby)` in
 * data/feedback.ts, which this module does not import: that one reads the build's constants
 * and this one also runs in Node, for the blind voice test). Null without a Worker.
 */
export function regularsEndpoint(feedback: string | null, route: 'match' | 'move'): string | null {
  return feedback === null ? null : feedback.replace(/\/api\/feedback$/, `/api/regulars/${route}`);
}

async function post(endpoint: string, body: unknown, timeoutMs: number, fetcher: typeof fetch): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetcher(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    // 204: nothing to say (the day's ceiling, a slow or declined call). Anything but 200 is silence.
    if (response.status !== 200) return null;
    return (await response.json()) as unknown;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Ask a regular about a finished match. Null for silence: offline, over the ceiling, slow, or a reply that does not read. */
export async function askRegular(endpoint: string, request: MatchRequest, fetcher: typeof fetch = fetch): Promise<MatchReply | null> {
  return parseMatchReply(await post(endpoint, request, 30_000, fetcher));
}

// ─── The Claude seat ───────────────────────────────────────────────────────

const SUIT_LETTER: Readonly<Record<string, string>> = { spades: 'S', hearts: 'H', diamonds: 'D', clubs: 'C' };
const RANK_WORD: Readonly<Record<number, string>> = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };

/** "QS", "10H"; null for a card outside the plain pack. */
export function cardCode(card: Card): string | null {
  const suit = SUIT_LETTER[card.suit];
  if (suit === undefined || !Number.isInteger(card.rank) || card.rank < 2 || card.rank > 14) return null;
  return `${RANK_WORD[card.rank] ?? card.rank}${suit}`;
}

/**
 * What the Claude seat may see, built field by field from the hand: its own
 * cards, the cards already played, and the scores. Never another seat's hand.
 * Null when the seat is not about to play a card at a game with a Claude seat.
 */
export function seatRequest(def: GameDef, hand: HandState, seat: SeatIndex, matchScores: readonly number[], target: number): { readonly request: SeatRequest; readonly legal: readonly Card[] } | null {
  if (!isClaudeSeatGame(def.id) || hand.phase.kind !== 'playing' || hand.phase.currentPlayer !== seat) return null;
  const players = def.seatCount ?? 4;
  const rel = (s: number) => (s - seat + players) % players;
  const codes = (cs: readonly Card[]): string[] | null => {
    const out = cs.map(cardCode);
    return out.every((c): c is string => c !== null) ? out : null;
  };
  const legal = def.legalMoves(hand, seat);
  const mine = codes(hand.hands[seat] ?? []);
  const legalCodes = codes(legal);
  if (mine === null || legalCodes === null || legalCodes.length === 0) return null;
  const tricks: SeatTrick[] = [];
  for (const t of hand.completedTricks) {
    const played = codes(t.plays.map((p) => p.card));
    const first = t.plays[0];
    if (played === null || first === undefined) return null;
    tricks.push({ leader: rel(first.seat), cards: played, winner: rel(t.winner) });
  }
  const live = hand.phase.trick.plays;
  if (live.length > 0) {
    const played = codes(live.map((p) => p.card));
    if (played === null) return null;
    tricks.push({ leader: rel(live[0]!.seat), cards: played });
  }
  const scores = Array.from({ length: players }, (_, i) => Math.round(matchScores[(seat + i) % players] ?? 0));
  return { request: { game: def.id, players, hand: mine, legal: legalCodes, tricks, scores, target: Math.round(target) }, legal };
}

/** Ask Claude for the seat's card. Null (play the bot's own card) when it is slow, silent, or names a card that is not legal. */
export async function askSeat(endpoint: string, asked: { readonly request: SeatRequest; readonly legal: readonly Card[] }, fetcher: typeof fetch = fetch): Promise<Card | null> {
  const reply = await post(endpoint, asked.request, 7_000, fetcher);
  if (reply === null || typeof reply !== 'object') return null;
  const code = (reply as { card?: unknown }).card;
  return asked.legal.find((c) => cardCode(c) === code) ?? null;
}
