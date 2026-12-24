// Claude-powered regulars: the shapes that cross the wire, the prompts, and
// the price of a call. Shared by the Worker (which holds the API key and makes
// the call), the browser (which sends facts and keeps the replies) and
// bin/voice-test.ts (the blind model test).
//
// Two requests:
//   - a finished MATCH: the regular who had most to do with it gets the last
//     word, updates its notebook about the player, and writes the greeting it
//     will give next time. One call a match. The notebook lives in the
//     player's browser and travels with the request; no server keeps it.
//   - a MOVE for the Claude seat, a novelty: Claude picks the card one seat
//     plays from that seat's own view of the hand. The table's ordinary bot
//     has already chosen a card, which is played if Claude is slow, wrong or
//     over budget, so the seat always produces a legal move.
//
// The browser sends facts in fixed fields, never a prompt: the Worker builds
// the prompt from them here, so the endpoint cannot be used as a general
// Claude proxy. Names must come from the regulars' pool; the free text (the
// hand lines and the notebook) is length-capped and restricted to plain
// characters. Everything here is pure.

import { PYNCHON_NAMES } from '../bots/regulars.js';
import { temperamentOf } from '../bots/temperament.js';
import { isClaudeSeatGame, type ClaudeSeatGame } from './claudeSeat.js';

/** The games a regular can talk about (step 1). */
export const REGULAR_GAMES = ['hearts', 'spades'] as const;
export type RegularGame = (typeof REGULAR_GAMES)[number];
export const isRegularGame = (g: unknown): g is RegularGame => typeof g === 'string' && (REGULAR_GAMES as readonly string[]).includes(g);

export { CLAUDE_SEAT_GAMES, CLAUDE_SEAT_NAME, isClaudeSeatGame, type ClaudeSeatGame } from './claudeSeat.js';

export const MAX_REGULARS_BODY_BYTES = 20_000;
/** A notebook: at most this many lines, each at most this long. */
export const MAX_NOTES = 10;
export const MAX_NOTE_LENGTH = 140;
/** A spoken line (closing word, greeting). */
export const MAX_LINE_LENGTH = 260;
/** Facts of a match: at most this many hand lines, each at most this long. */
export const MAX_HAND_LINES = 30;
export const MAX_HAND_LINE_LENGTH = 360;

// ─── Models and money ──────────────────────────────────────────────────────

/** US dollars per million tokens, Anthropic's list prices read 2026-12-22. A model not listed here cannot be metered, so it is refused. */
export const MODEL_PRICES: Readonly<Record<string, { readonly input: number; readonly output: number }>> = {
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
  'claude-sonnet-5-6': { input: 2, output: 10 },
  'claude-opus-5-6': { input: 4, output: 20 },
};
/** The voice of the regulars until the blind test picks one (`REGULARS_MODEL` on the Worker overrides). */
export const DEFAULT_REGULARS_MODEL = 'claude-opus-5-6';
/** The Claude seat makes about 13 calls a hand, so it starts on the cheapest model (`CLAUDE_SEAT_MODEL` overrides). */
export const DEFAULT_SEAT_MODEL = 'claude-haiku-5-5';
/** The deployment's ceiling, in US dollars a day (`REGULARS_DAILY_USD` overrides). */
export const DEFAULT_DAILY_USD = 1;

/** Money is counted in millionths of a dollar, as whole numbers. */
export function costMicros(model: string, inputTokens: number, outputTokens: number): number | null {
  const p = MODEL_PRICES[model];
  if (p === undefined) return null;
  return Math.ceil(inputTokens * p.input + outputTokens * p.output);
}

/** The most a call can cost: every character of the prompt a token (far more than the truth), and the whole output allowance used. */
export function worstCaseMicros(model: string, promptChars: number, maxTokens: number): number | null {
  return costMicros(model, promptChars, maxTokens);
}

// ─── The cast ──────────────────────────────────────────────────────────────

/**
 * A regular's role at the table: what it is there to do for the player. Drawn
 * from the same two dials as its play (nerve and aim), so the way a regular
 * talks and the way it plays agree.
 */
export interface Role {
  readonly id: string;
  /** How this regular talks, for the character sheet. Never shown to a player. */
  readonly brief: string;
}

const PHILOSOPHER: Role = { id: 'philosopher', brief: 'Gentle and unhurried. Takes the long view of a night of cards and finds something kind and true to say about it, most of all after a bad one.' };
const BOOKKEEPER: Role = { id: 'bookkeeper', brief: 'Precise. Remembers scores, dates and counts, and quotes them exactly. Dry, never unkind.' };
const QUIET_ONE: Role = { id: 'quiet-one', brief: 'Says very little. One dry sentence, often understated, and nothing wasted.' };
const HOST: Role = { id: 'host', brief: 'Warm and welcoming. Notices when the player has been away, is glad they came, and remembers their good nights.' };
const GAMBLER: Role = { id: 'gambler', brief: 'Loves a bold play, their own or the player\'s, and the story of a hand more than its score. A little superstitious. Cheerful in defeat when it was a good gamble.' };
const NEEDLER: Role = { id: 'needler', brief: 'A rival who keeps score. Teases, remembers every defeat, and owes the player one. The needling is fond, never cruel.' };

/** Six voices (Jeff, 2026-12-23: six that are easy to tell apart, not nine), by nerve then aim. */
const ROLES: readonly (readonly Role[])[] = [
  // nerve < 0 (cautious): aim < 0, aim = 0, aim > 0
  [PHILOSOPHER, PHILOSOPHER, BOOKKEEPER],
  // nerve = 0
  [QUIET_ONE, HOST, BOOKKEEPER],
  // nerve > 0 (bold)
  [GAMBLER, GAMBLER, NEEDLER],
];

/**
 * The Coach (Jeff's key role, 2026-12-22): the one role that belongs to a
 * person and not to the dials. A player has one Coach, the same regular at
 * every game (the app keeps the name and says who it is: `coach` on the
 * request). It is on the player's side, watches their play closely and names
 * what it saw, a tell or a misplay included, with nothing but warmth; it
 * speaks after wins as well as losses. It may only speak of a misplay the
 * hand lines state: the app works those out from the cards (regularsTalk.ts
 * `handLine`), the model does not.
 *
 * The tone is Jeff's (2026-12-23): "authoritative, kind, correcting, caring,
 * friendly, but challenging... it only works if he's good at it", and under
 * it a polite way of telling the player to focus.
 * Then, on hearing sample lines: "warmer I think, he's got to be overly
 * considerate to make up for the power imbalance". So kindness leads and the
 * correction stays exact.
 * And once more: "let's go warmer", a loving sir: courtly, openly fond, fatherly.
 */
export const COACH: Role = {
  id: 'coach',
  brief: [
    'The player\'s Coach, and good at it: kind first, then authoritative, correcting and challenging.',
    'He has coached card players for decades, has watched every card this one played, and knows the game cold. He also knows that he holds all the knowledge at this table and the player holds none of the power, so he goes out of his way to be considerate: he is plainly fond of the player, glad of their company, on their side, and he says so. The warmth comes first and is never held back to make a point.',
    'In manner he is a courtly, old-fashioned gentleman of the card room, openly and unashamedly affectionate in the way of a loving father or a favourite uncle: he is delighted when the player sits down, tells them so, and now and then, not every time, calls them "my friend". The affection is fatherly and never anything else. It is never withheld, least of all after a loss.',
    'His authority is in what he knows, never in his manner. He does not hedge about the cards, but he speaks gently, as to someone he likes and respects, and he often puts himself beside the player ("we", "let us") instead of above them.',
    'Praise from him is specific and true: he names the exact thing done well, from the hand lines, and lets the player hear that it pleased him.',
    'He corrects, because that is the kindest thing a coach can do. When the hand lines state a play the player could have made otherwise, he names ONE, without softening the fact itself, and gives the fix as a small rule the player can carry to the next hand. He makes plain that it is an ordinary slip that everyone makes and that he has made himself. One correction, never a list, never a scolding, never disappointment, never sarcasm.',
    'Under the kindness he does want the player\'s full attention, and asks for it the way a friend would: a lapse of concentration is not passed off as bad luck, but it is named with affection.',
    'He challenges: he may set the player one concrete thing to try next match, sized to what the hands showed, as something he is looking forward to seeing.',
    'Praise, a correction and a challenge are what he has to give, not a form he fills in. A good coach does not do all three every time: he says the one thing this night calls for, and you will be told which.',
    'If the hand lines state nothing to mend, he says the play was clean, is openly proud, and raises the bar a little.',
    'He never invents a play, a card or a number: only what the hand lines and the match line state.',
  ].join(' '),
};

const sign = (x: number): 0 | 1 | 2 => (x < 0 ? 0 : x > 0 ? 2 : 1);

/** The role `name` plays: the same at every table and every visit. */
export function roleOf(name: string): Role {
  const t = temperamentOf(name);
  return ROLES[sign(t.nerve ?? 0)]![sign(t.aim ?? 0)]!;
}

// ─── A finished match ──────────────────────────────────────────────────────

export interface MatchStanding {
  /** A regular's name, or "You". */
  readonly name: string;
  readonly role: 'you' | 'partner' | 'opponent';
  readonly score: number;
  readonly won: boolean;
}

export interface MatchRequest {
  readonly game: RegularGame;
  /** The regular who speaks: one of the opponents in `standing`. */
  readonly regular: string;
  /** The player's local date, YYYY-MM-DD. */
  readonly day: string;
  /** Days since this regular last played the player; null for a first meeting. */
  readonly daysSince: number | null;
  /** The player's record against this regular at this game, this match included. */
  readonly record: { readonly wins: number; readonly losses: number; readonly ties: number };
  readonly standing: readonly MatchStanding[];
  /** What happened, a line a hand, written by the app from the hands' records. */
  readonly hands: readonly string[];
  /** The regular's notebook about the player as it stands. */
  readonly notes: readonly string[];
  /** True when the speaker sits in the coach's chair (see COACH). */
  readonly coach?: true;
  /** The closing line this regular said last time, so it does not say it again. */
  readonly said?: string;
}

export interface MatchReply {
  /** The regular's last word on this match. */
  readonly closing: string;
  /** The notebook, rewritten. */
  readonly notes: readonly string[];
  /** The greeting for a player back within a few days. */
  readonly soon: string;
  /** The greeting for a player who has been away a while. */
  readonly later: string;
}

type Parsed<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string };
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

const NAME_POOL: ReadonlySet<string> = new Set<string>(PYNCHON_NAMES);
const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isCount = (x: unknown, max: number): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= max;
const isScore = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && Math.abs(x) <= 100_000;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
/** Plain text only: letters, digits, spaces, the four suits and everyday punctuation. No line breaks, brackets or markup. */
const PLAIN_RE = /^[\p{L}\p{N} .,;:!?'’"“”()+\-–—/&%#♠♥♦♣]*$/u;

/** A line of free text made safe to keep or to show: one line, plain characters, trimmed and cut to length. Null when nothing is left. */
export function plainLine(x: unknown, max: number): string | null {
  if (typeof x !== 'string') return null;
  const line = x.replace(/\s+/g, ' ').trim();
  if (line === '' || !PLAIN_RE.test(line)) return null;
  return line.length <= max ? line : `${line.slice(0, max - 1).trimEnd()}…`;
}

function plainLines(x: unknown, maxLines: number, maxLength: number): readonly string[] | null {
  if (!Array.isArray(x) || x.length > maxLines) return null;
  const out: string[] = [];
  for (const item of x) {
    if (typeof item !== 'string' || item.length > maxLength) return null;
    const line = plainLine(item, maxLength);
    if (line === null) return null;
    out.push(line);
  }
  return out;
}

export function parseMatchRequest(x: unknown): Parsed<MatchRequest> {
  if (!isObject(x)) return fail('not an object');
  if (!isRegularGame(x.game)) return fail('game');
  if (typeof x.regular !== 'string' || !NAME_POOL.has(x.regular)) return fail('regular');
  if (typeof x.day !== 'string' || !DAY_RE.test(x.day)) return fail('day');
  if (x.daysSince !== null && !isCount(x.daysSince, 100_000)) return fail('daysSince');
  const r = x.record;
  if (!isObject(r) || !isCount(r.wins, 100_000) || !isCount(r.losses, 100_000) || !isCount(r.ties, 100_000)) return fail('record');
  if (!Array.isArray(x.standing) || x.standing.length < 2 || x.standing.length > 6) return fail('standing');
  const standing: MatchStanding[] = [];
  for (const s of x.standing as unknown[]) {
    if (!isObject(s)) return fail('standing');
    if (s.role !== 'you' && s.role !== 'partner' && s.role !== 'opponent') return fail('standing role');
    if (typeof s.name !== 'string' || (s.role === 'you' ? s.name !== 'You' : !NAME_POOL.has(s.name))) return fail('standing name');
    if (!isScore(s.score) || typeof s.won !== 'boolean') return fail('standing score');
    standing.push({ name: s.name, role: s.role, score: s.score, won: s.won });
  }
  if (standing.filter((s) => s.role === 'you').length !== 1) return fail('standing you');
  if (x.coach !== undefined && x.coach !== true) return fail('coach');
  const said = x.said === undefined ? undefined : plainLine(x.said, MAX_LINE_LENGTH);
  if (said === null) return fail('said');
  // An opponent speaks; a partner only as the coach.
  if (!standing.some((s) => s.name === x.regular && (s.role === 'opponent' || (s.role === 'partner' && x.coach === true)))) return fail('regular is not at the table');
  const hands = plainLines(x.hands, MAX_HAND_LINES, MAX_HAND_LINE_LENGTH);
  if (hands === null || hands.length === 0) return fail('hands');
  const notes = plainLines(x.notes, MAX_NOTES, MAX_NOTE_LENGTH);
  if (notes === null) return fail('notes');
  return {
    ok: true,
    value: {
      game: x.game,
      regular: x.regular,
      day: x.day,
      daysSince: x.daysSince as number | null,
      record: { wins: r.wins, losses: r.losses, ties: r.ties },
      standing,
      hands,
      notes,
      ...(x.coach === true ? { coach: true as const } : {}),
      ...(said !== undefined ? { said } : {}),
    },
  };
}

/** A reply made safe: every line plain and cut to length. Null unless there is a closing line and both greetings. */
export function parseMatchReply(x: unknown): MatchReply | null {
  if (!isObject(x)) return null;
  const closing = plainLine(x.closing, MAX_LINE_LENGTH);
  const soon = plainLine(x.soon, MAX_LINE_LENGTH);
  const later = plainLine(x.later, MAX_LINE_LENGTH);
  if (closing === null || soon === null || later === null || !Array.isArray(x.notes)) return null;
  const notes: string[] = [];
  for (const n of x.notes as unknown[]) {
    const line = plainLine(n, MAX_NOTE_LENGTH);
    if (line !== null && notes.length < MAX_NOTES) notes.push(line);
  }
  return { closing, notes, soon, later };
}

const GAME_NAME: Readonly<Record<RegularGame, string>> = { hearts: 'Hearts', spades: 'Spades' };

export const MATCH_REPLY_SCHEMA = {
  type: 'object',
  properties: {
    closing: { type: 'string' },
    notes: { type: 'array', items: { type: 'string' } },
    soon: { type: 'string' },
    later: { type: 'string' },
  },
  required: ['closing', 'notes', 'soon', 'later'],
  additionalProperties: false,
} as const;

/** The character sheet: who is speaking and the rules every regular keeps. */
export function characterSheet(name: string, coach = false): string {
  const role = coach ? COACH : roleOf(name);
  return [
    `You write the table talk of ${name}, one of the regulars at Trystero, an online card parlor where a person plays trick-taking games against the house's players.`,
    `${name} is an original character of this parlor: do not quote, imitate or refer to any book, film or real person.`,
    `How ${name} talks: ${role.brief}`,
    'Rules every regular keeps:',
    '- Speak to the player as "you". No emoji, no stage directions.',
    `- Sound like a person talking across a card table, never like a report or a review. One thought, said the way it would be said aloud: contractions, an easy rhythm, ${coach ? 'one to three sentences and often one is enough' : 'one or two sentences'}. No list of points, no colon or semicolon, no summary of the score, and do not open with "Well", "Ah", the player's name or a verdict on the match.`,
    '- Speak only of what the facts you are given show. Never invent a card, a score or a past evening.',
    coach ? '- Warm always. Never mock a mistake, and never gloat.' : '- Wry and warm. Never mock a mistake, and never gloat without affection.',
    '- Never promise how you will play in future, and never describe your own temperament or style in so many words.',
    '- Never mention being an AI, a model, a prompt or a notebook. The lines are said aloud at a card table.',
  ].join('\n');
}

/** The hand lines state a play of the player's that could have been made otherwise (regularsTalk.ts `misplays`, or a missed Spades bid). */
const somethingToMend = (req: MatchRequest): boolean => req.hands.some((h) => /You took (?:a trick|\d+ tricks) with points|your partner was winning|missed it in [1-9]/.test(h));

const COACH_BEATS_MEND = [
  'Tonight, only the correction: the one play the lines state, what it cost and the small rule that fixes it, said with affection. No praise first, no challenge after.',
  'Tonight, the thing they did best and then the one correction with its fix, run together as one thought the way you would say it walking them to the door.',
  'Tonight, the one correction and what you would like to see them try next match. Skip the praise; they know you are fond of them.',
  'Tonight, mostly that you enjoyed their company and how the night went as a whole, with the one correction dropped in lightly, in passing.',
] as const;
const COACH_BEATS_CLEAN = [
  'Tonight, only praise: the single play or habit in the lines that pleased you most and why it matters. Nothing to fix, no challenge.',
  'Tonight, say the play was clean and raise the bar: one concrete thing to try next match.',
  'Tonight, talk about the night as a whole from the match line, as a proud coach would, in one easy thought.',
] as const;
const REGULAR_BEATS = [
  'Speak about one particular hand from the list, the one that stuck with you.',
  'Speak about how things stand between the two of you, from the record.',
  'Speak about the finish: how close it was or was not, from the final scores.',
  'Speak about something in how the player plays that the hands show, in your own way.',
] as const;

/**
 * What tonight's closing line is about. The same three-part line every match
 * reads as a form letter (Jeff, 2026-12-24: "stilted and formulaic"), so the
 * code picks the line's one subject and the model finds the words. Picked from
 * the request alone, so asking twice about one match asks for the same line.
 */
export function closingBeat(req: MatchRequest): string {
  const turn = req.record.wins + req.record.losses + req.record.ties + req.hands.length + Number(req.day.slice(-2));
  const beats = req.coach === true ? (somethingToMend(req) ? COACH_BEATS_MEND : COACH_BEATS_CLEAN) : REGULAR_BEATS;
  return beats[turn % beats.length]!;
}

/** The request for a finished match, in words. */
export function matchPrompt(req: MatchRequest): string {
  const game = GAME_NAME[req.game];
  const standing = req.standing
    .map((s) => `${s.name}${s.role === 'you' ? ' (the player)' : ''}${s.role === 'partner' ? ' (the player\'s partner)' : ''}${s.name === req.regular ? ' (you, the speaker)' : ''}: ${s.score}${s.won ? ', won' : ''}`)
    .join('; ');
  const met = req.daysSince === null ? 'This was your first match against the player.' : `You last played the player ${req.daysSince === 0 ? 'earlier today' : `${req.daysSince} day${req.daysSince === 1 ? '' : 's'} ago`}.`;
  return [
    `A match of ${game} has just ended on ${req.day}. ${game === 'Hearts' ? 'Low score wins.' : 'High score wins.'}`,
    `Final scores: ${standing}.`,
    `The player's record against you at ${game}, this match included: ${req.record.wins} won, ${req.record.losses} lost${req.record.ties > 0 ? `, ${req.record.ties} tied` : ''}.`,
    met,
    'The hands, in order:',
    ...req.hands.map((h) => `- ${h}`),
    req.notes.length > 0 ? 'Your notebook about this player:' : 'Your notebook about this player is empty.',
    ...req.notes.map((n) => `- ${n}`),
    '',
    'Write four things.',
    `closing: what you say to the player now. ${closingBeat(req)}${req.said !== undefined ? ` Last time you said: "${req.said}" Do not open the same way, follow the same order or reuse its phrases.` : ''} At most ${MAX_LINE_LENGTH} characters.`,
    `notes: your notebook, rewritten. At most ${MAX_NOTES} lines of at most ${MAX_NOTE_LENGTH} characters, table facts only: dated moments worth remembering ("${req.day}, ${game}: ..."), ${req.coach === true ? 'any challenge you have set them, up to three things in the player\'s game you are working on with them, and how each is coming along' : 'up to three habits in how the player plays if the hands show any'}, and one line on where things stand between you. Keep the old lines that still matter, drop the stale ones, and add what this match earned.`,
    `soon: the greeting you will give if the player sits down again within a few days. It may recall this match. At most ${MAX_LINE_LENGTH} characters.`,
    `later: the greeting you will give if the player has been away a week or more. It must still make sense months from now. At most ${MAX_LINE_LENGTH} characters.`,
  ].join('\n');
}

// ─── The Claude seat ───────────────────────────────────────────────────────

/** A card as the seat request spells it: rank then suit letter, "QS", "10H". */
export const CARD_RE = /^(?:10|[2-9JQKA])[SHDC]$/;

export interface SeatTrick {
  /** Seats are numbered from the Claude seat: 0 is Claude, 1 the player to its left, and so on. */
  readonly leader: number;
  /** The cards in the order they were played, starting with the leader. */
  readonly cards: readonly string[];
  /** Who took it; absent for the trick in progress. */
  readonly winner?: number;
}

export interface SeatRequest {
  readonly game: ClaudeSeatGame;
  /** Players at the table (3 to 6). */
  readonly players: number;
  /** The cards Claude holds. */
  readonly hand: readonly string[];
  /** The cards it may play now; the reply is one of these. */
  readonly legal: readonly string[];
  /** Finished tricks, in order, then the trick in progress if any card is on it. */
  readonly tricks: readonly SeatTrick[];
  /** Match scores before this hand, from the Claude seat round the table. */
  readonly scores: readonly number[];
  readonly target: number;
}

function cards(x: unknown, max: number): readonly string[] | null {
  if (!Array.isArray(x) || x.length > max) return null;
  for (const c of x) if (typeof c !== 'string' || !CARD_RE.test(c)) return null;
  return x as string[];
}

export function parseSeatRequest(x: unknown): Parsed<SeatRequest> {
  if (!isObject(x)) return fail('not an object');
  if (!isClaudeSeatGame(x.game)) return fail('game');
  if (typeof x.players !== 'number' || !Number.isInteger(x.players) || x.players < 3 || x.players > 6) return fail('players');
  const players = x.players;
  const hand = cards(x.hand, 26);
  if (hand === null || hand.length === 0) return fail('hand');
  const legal = cards(x.legal, 26);
  if (legal === null || legal.length === 0 || !legal.every((c) => hand.includes(c))) return fail('legal');
  if (!Array.isArray(x.tricks) || x.tricks.length > 26) return fail('tricks');
  const tricks: SeatTrick[] = [];
  for (const t of x.tricks as unknown[]) {
    if (!isObject(t) || !isCount(t.leader, players - 1)) return fail('trick');
    const played = cards(t.cards, players);
    if (played === null || played.length === 0) return fail('trick cards');
    if (t.winner !== undefined && !isCount(t.winner, players - 1)) return fail('trick winner');
    tricks.push({ leader: t.leader, cards: played, ...(t.winner !== undefined ? { winner: t.winner } : {}) });
  }
  if (!Array.isArray(x.scores) || x.scores.length !== players || !x.scores.every(isScore)) return fail('scores');
  if (!isCount(x.target, 100_000)) return fail('target');
  return { ok: true, value: { game: x.game, players, hand, legal, tricks, scores: x.scores as number[], target: x.target } };
}

const SEAT_WORD = ['You', 'Left', 'Across', 'Right', 'Fifth', 'Sixth'] as const;
const seatWord = (seat: number, players: number): string => (players === 4 ? SEAT_WORD[seat]! : seat === 0 ? 'You' : `Seat ${seat}`);

export const SEAT_SYSTEM = [
  'You are playing one seat at a table of Hearts. Choose the card to play.',
  'Hearts: follow the suit led if you can. The highest card of the suit led takes the trick. Each heart taken is 1 point and the queen of spades (QS) is 13; points are bad, and the lowest score wins when someone reaches the target.',
  'A player who takes every heart and the queen of spades in one hand "shoots the moon": the others take 26 each instead. Stop another player doing it when it looks likely.',
  'Cards are written rank then suit: QS is the queen of spades, 10H the ten of hearts. Answer with one card from the legal list.',
].join('\n');

export function seatPrompt(req: SeatRequest): string {
  const who = (s: number) => seatWord(s, req.players);
  const done = req.tricks.filter((t) => t.winner !== undefined);
  const live = req.tricks.find((t) => t.winner === undefined);
  const line = (t: SeatTrick) => t.cards.map((c, i) => `${who((t.leader + i) % req.players)} ${c}`).join(', ');
  return [
    `Players: ${req.players}. Play goes round from you to ${who(1)}.`,
    `Match scores before this hand: ${req.scores.map((s, i) => `${who(i)} ${s}`).join(', ')}. The match ends at ${req.target}.`,
    done.length > 0 ? 'Tricks so far:' : 'No trick has been played yet.',
    ...done.map((t, i) => `${i + 1}. ${line(t)}. Taken by ${who(t.winner!)}.`),
    live !== undefined ? `The trick in progress: ${line(live)}. It is your turn.` : 'You are on lead.',
    `Your hand: ${req.hand.join(' ')}.`,
    `Legal cards: ${req.legal.join(' ')}.`,
  ].join('\n');
}

export const seatReplySchema = (legal: readonly string[]) =>
  ({
    type: 'object',
    properties: { card: { type: 'string', enum: [...legal] } },
    required: ['card'],
    additionalProperties: false,
  }) as const;

/** The card a reply names, if it is one of the legal ones. */
export function parseSeatReply(x: unknown, legal: readonly string[]): string | null {
  if (!isObject(x) || typeof x.card !== 'string') return null;
  return legal.includes(x.card) ? x.card : null;
}
