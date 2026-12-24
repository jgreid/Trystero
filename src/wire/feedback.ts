// Playtest feedback: the "how was that hand?" thumbs a tester taps on the hand
// summary, the optional note, and the context that makes it readable later
// (the game, the bots at the table, the settings, the score).
//
// One module for both ends: the UI builds a `FeedbackSubmission`
// (src/ui/data/feedback.ts), the Worker validates it with `parseFeedback`
// before its FeedbackLog Durable Object stores it, and the admin read
// (GET /admin/feedback, the `?feedback` page) aggregates it with
// `summarizeFeedback` / exports it with `feedbackCsv`. It is not part of the
// game protocol (STAGE3_PROTOCOL.md): no room, no seat credential, and nothing
// in it is hidden information — a finished hand only.
//
// Every field is bounded so a hostile client can store at most a few hundred
// bytes per entry; the store also caps the entry count (FeedbackLog.ts).

export const FEEDBACK_KINDS = ['hand', 'match', 'daily'] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];

export const FEEDBACK_MODES = ['local', 'remote', 'daily'] as const;
export type FeedbackMode = (typeof FEEDBACK_MODES)[number];

/** 'none': a beta question answered without a thumb (the answer is the feedback). */
export type FeedbackVerdict = 'up' | 'down' | 'none';

/** The longest note a tester can attach. */
export const MAX_FEEDBACK_COMMENT = 500;
/** The largest request body the Worker reads. */
export const MAX_FEEDBACK_BODY_BYTES = 4096;

const MAX_SHORT = 64;
const MAX_OPTIONS = 12;
/** The largest table (Oh Hell, Maxwell's Demon, Hearts and Under the Rose seat up to six). */
const MAX_SEATS = 6;
/** A beta game asks one question a hand (src/ui/data/beta.ts); an entry holds a few at most. */
const MAX_ANSWERS = 4;
const ANSWER_KEY_RE = /^[a-z0-9-]{1,32}$/;
const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

export type FeedbackOptionValue = string | number | boolean;

/** What the UI sends. The `id` is the client's: a second send with the same id (the note) updates the entry. */
export interface FeedbackSubmission {
  readonly id: string;
  readonly kind: FeedbackKind;
  readonly verdict: FeedbackVerdict;
  readonly game: string;
  readonly mode: FeedbackMode;
  readonly comment?: string;
  /** A beta game's question answered: the question's id and the answer tapped, in its own words. */
  readonly answers?: Readonly<Record<string, string>>;
  /** Who sat where: 'human' or a bot strategy id, seat 0 first. Absent at a remote table. */
  readonly seats?: readonly string[];
  /** The settings that shape play: target score, bidding system, server bot count, daily board number… */
  readonly options?: Readonly<Record<string, FeedbackOptionValue>>;
  /** The tester's seat (the scores are seat-indexed). */
  readonly seat?: number;
  readonly hand?: number;
  /** This hand's scores, by seat. */
  readonly handScores?: readonly number[];
  /** The match totals after it, by seat. */
  readonly scores?: readonly number[];
  /** An anonymous per-browser id, so repeat votes from one person can be told apart. */
  readonly tester?: string;
  /** The display name the tester set (Settings → Network), if any. */
  readonly name?: string;
  /** The build: version and short sha. */
  readonly build?: string;
}

/** What the store keeps: the submission plus when it first arrived (and was last updated). */
export interface FeedbackEntry extends FeedbackSubmission {
  readonly ts: number;
  readonly updated?: number;
}

export type ParseResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const shortString = (v: unknown, max = MAX_SHORT): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;

const finiteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e7;

const numberList = (v: unknown): v is number[] => Array.isArray(v) && v.length <= MAX_SEATS && v.every(finiteNumber);

/**
 * Validate an untrusted body into a submission. Unknown fields are dropped;
 * a malformed optional field is an error rather than silently lost, so a UI
 * bug shows up in tests instead of as missing context in the data.
 */
export function parseFeedback(raw: unknown): ParseResult<FeedbackSubmission> {
  if (!isRecord(raw)) return { ok: false, error: 'body must be an object' };
  const { id, kind, verdict, game, mode } = raw;
  if (typeof id !== 'string' || !ID_RE.test(id)) return { ok: false, error: 'bad id' };
  if (!FEEDBACK_KINDS.includes(kind as FeedbackKind)) return { ok: false, error: 'bad kind' };
  if (verdict !== 'up' && verdict !== 'down' && verdict !== 'none') return { ok: false, error: 'bad verdict' };
  if (!shortString(game) || !/^[A-Za-z0-9_-]+$/.test(game)) return { ok: false, error: 'bad game' };
  if (!FEEDBACK_MODES.includes(mode as FeedbackMode)) return { ok: false, error: 'bad mode' };
  const out: { -readonly [K in keyof FeedbackSubmission]: FeedbackSubmission[K] } = {
    id,
    kind: kind as FeedbackKind,
    verdict,
    game,
    mode: mode as FeedbackMode,
  };

  if (raw.comment !== undefined) {
    if (typeof raw.comment !== 'string' || raw.comment.length > MAX_FEEDBACK_COMMENT) return { ok: false, error: 'bad comment' };
    const comment = raw.comment.trim();
    if (comment !== '') out.comment = comment;
  }
  if (raw.answers !== undefined) {
    if (!isRecord(raw.answers)) return { ok: false, error: 'bad answers' };
    const entries = Object.entries(raw.answers);
    if (entries.length > MAX_ANSWERS) return { ok: false, error: 'too many answers' };
    const answers: Record<string, string> = {};
    for (const [k, v] of entries) {
      if (!ANSWER_KEY_RE.test(k) || !shortString(v, 32)) return { ok: false, error: 'bad answer' };
      answers[k] = v;
    }
    if (entries.length > 0) out.answers = answers;
  }
  if (verdict === 'none' && out.answers === undefined && out.comment === undefined) return { ok: false, error: 'nothing said' };
  if (raw.seats !== undefined) {
    if (!Array.isArray(raw.seats) || raw.seats.length > MAX_SEATS || !raw.seats.every((s) => shortString(s, 32))) {
      return { ok: false, error: 'bad seats' };
    }
    out.seats = raw.seats as string[];
  }
  if (raw.options !== undefined) {
    if (!isRecord(raw.options)) return { ok: false, error: 'bad options' };
    const entries = Object.entries(raw.options);
    if (entries.length > MAX_OPTIONS) return { ok: false, error: 'too many options' };
    const options: Record<string, FeedbackOptionValue> = {};
    for (const [k, v] of entries) {
      if (!shortString(k, 32)) return { ok: false, error: 'bad option name' };
      if (!(typeof v === 'boolean' || finiteNumber(v) || (typeof v === 'string' && v.length <= MAX_SHORT))) {
        return { ok: false, error: `bad option ${k}` };
      }
      options[k] = v;
    }
    out.options = options;
  }
  if (raw.seat !== undefined) {
    if (!Number.isInteger(raw.seat) || (raw.seat as number) < 0 || (raw.seat as number) >= MAX_SEATS) return { ok: false, error: 'bad seat' };
    out.seat = raw.seat as number;
  }
  if (raw.hand !== undefined) {
    if (!Number.isInteger(raw.hand) || (raw.hand as number) < 0 || (raw.hand as number) > 10_000) return { ok: false, error: 'bad hand' };
    out.hand = raw.hand as number;
  }
  if (raw.handScores !== undefined) {
    if (!numberList(raw.handScores)) return { ok: false, error: 'bad handScores' };
    out.handScores = raw.handScores;
  }
  if (raw.scores !== undefined) {
    if (!numberList(raw.scores)) return { ok: false, error: 'bad scores' };
    out.scores = raw.scores;
  }
  for (const key of ['tester', 'name', 'build'] as const) {
    const v = raw[key];
    if (v === undefined) continue;
    if (typeof v !== 'string' || v.length > MAX_SHORT) return { ok: false, error: `bad ${key}` };
    const trimmed = v.trim();
    if (trimmed !== '') out[key] = trimmed;
  }
  return { ok: true, value: out };
}

// ─── Reading it back ────────────────────────────────────────────────────────

export interface FeedbackTally {
  readonly up: number;
  readonly down: number;
  /** Entries with a note. */
  readonly comments: number;
  /** Distinct testers (entries without a tester id count as one each). */
  readonly testers: number;
  /** The newest entry's time. */
  readonly last: number;
}

export interface FeedbackGroup extends FeedbackTally {
  readonly game: string;
  /** For the per-table rows: who sat at the table (seats joined), or "remote, N bots". */
  readonly table?: string;
}

export interface FeedbackSummary {
  readonly total: FeedbackTally;
  /** One row per game, most entries first. */
  readonly byGame: readonly FeedbackGroup[];
  /** One row per game and table make-up (the bots in play), most entries first. */
  readonly byTable: readonly FeedbackGroup[];
}

/** How the table was made up: the seats in order, or the server's bot count at a remote table. */
export function tableOf(e: FeedbackSubmission): string {
  if (e.seats !== undefined && e.seats.length > 0) return e.seats.join(',');
  if (e.mode === 'remote') {
    const bots = e.options?.['bots'];
    return typeof bots === 'number' ? `remote, ${bots} bot${bots === 1 ? '' : 's'}` : 'remote';
  }
  return e.mode;
}

function tally(entries: readonly FeedbackEntry[]): FeedbackTally {
  let up = 0;
  let down = 0;
  let comments = 0;
  let last = 0;
  const testers = new Set<string>();
  let anonymous = 0;
  for (const e of entries) {
    if (e.verdict === 'up') up++;
    else if (e.verdict === 'down') down++;
    if (e.comment !== undefined) comments++;
    if (e.tester !== undefined) testers.add(e.tester);
    else anonymous++;
    last = Math.max(last, e.updated ?? e.ts);
  }
  return { up, down, comments, testers: testers.size + anonymous, last };
}

function grouped(entries: readonly FeedbackEntry[], key: (e: FeedbackEntry) => string): Map<string, FeedbackEntry[]> {
  const groups = new Map<string, FeedbackEntry[]>();
  for (const e of entries) {
    const k = key(e);
    const list = groups.get(k);
    if (list) list.push(e);
    else groups.set(k, [e]);
  }
  return groups;
}

const byVolume = (a: FeedbackGroup, b: FeedbackGroup): number =>
  b.up + b.down - (a.up + a.down) || a.game.localeCompare(b.game) || (a.table ?? '').localeCompare(b.table ?? '');

/** Thumbs per game and per table make-up. */
export function summarizeFeedback(entries: readonly FeedbackEntry[]): FeedbackSummary {
  const byGame = [...grouped(entries, (e) => e.game)].map(([game, list]) => ({ game, ...tally(list) }));
  const byTable = [...grouped(entries, (e) => `${e.game}\n${tableOf(e)}`)].map(([k, list]) => {
    const [game, table] = k.split('\n') as [string, string];
    return { game, table, ...tally(list) };
  });
  return { total: tally(entries), byGame: byGame.sort(byVolume), byTable: byTable.sort(byVolume) };
}

const CSV_COLUMNS = [
  'time',
  'game',
  'kind',
  'verdict',
  'comment',
  'answers',
  'mode',
  'table',
  'options',
  'seat',
  'hand',
  'hand scores',
  'match scores',
  'tester',
  'name',
  'build',
] as const;

/**
 * One CSV cell, quoted when it needs to be. A leading = + - @ gets a quote
 * mark in front so a spreadsheet never runs a tester's note as a formula; a
 * plain list of numbers (the score columns) is left alone.
 */
function csvCell(value: string): string {
  const numbers = /^-?\d+(\.\d+)?( -?\d+(\.\d+)?)*$/.test(value);
  const safe = !numbers && /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Every entry as CSV, oldest first, for a spreadsheet. */
export function feedbackCsv(entries: readonly FeedbackEntry[]): string {
  const rows = [...entries]
    .sort((a, b) => a.ts - b.ts)
    .map((e) =>
      [
        new Date(e.ts).toISOString(),
        e.game,
        e.kind,
        e.verdict,
        e.comment ?? '',
        Object.entries(e.answers ?? {})
          .map(([k, v]) => `${k}=${v}`)
          .join('; '),
        e.mode,
        tableOf(e),
        Object.entries(e.options ?? {})
          .map(([k, v]) => `${k}=${String(v)}`)
          .join('; '),
        e.seat === undefined ? '' : String(e.seat),
        e.hand === undefined ? '' : String(e.hand),
        (e.handScores ?? []).join(' '),
        (e.scores ?? []).join(' '),
        e.tester ?? '',
        e.name ?? '',
        e.build ?? '',
      ]
        .map(csvCell)
        .join(','),
    );
  return [CSV_COLUMNS.join(','), ...rows].join('\n') + '\n';
}

// ─── A digest to read ───────────────────────────────────────────────────────

const liked = (t: { readonly up: number; readonly down: number }): string =>
  t.up + t.down === 0 ? '–' : `${Math.round((100 * t.up) / (t.up + t.down))}%`;

const day = (ts: number): string => new Date(ts).toISOString().slice(0, 10);

/** A tester's text on one line, with nothing a Markdown reader would act on. */
const quoted = (text: string): string => text.replace(/\s+/g, ' ').replace(/[|<>`[\]]/g, (c) => `\\${c}`);

export interface DigestOptions {
  /** A game's display name for its id; the id when absent. */
  readonly gameName?: (id: string) => string;
  /** Only entries first sent at or after this time. */
  readonly since?: number;
  /** Only this game's entries. */
  readonly game?: string;
  /** A beta question's wording for its id (src/ui/data/beta.ts betaQuestionText); the id when absent. */
  readonly question?: (game: string, id: string) => string;
}

export interface AnswerTally {
  readonly game: string;
  readonly question: string;
  /** Each answer and how often it was tapped, most tapped first. */
  readonly answers: readonly (readonly [answer: string, count: number])[];
  readonly total: number;
  /** Distinct testers who answered (entries without a tester id count as one each). */
  readonly testers: number;
}

/** The beta questions' answers, counted per game and question, in the order first answered. */
export function tallyAnswers(entries: readonly FeedbackEntry[]): AnswerTally[] {
  const rows = new Map<string, { game: string; question: string; counts: Map<string, number>; testers: Set<string>; anonymous: number }>();
  for (const e of entries) {
    for (const [question, answer] of Object.entries(e.answers ?? {})) {
      const key = `${e.game}\n${question}`;
      let row = rows.get(key);
      if (!row) rows.set(key, (row = { game: e.game, question, counts: new Map(), testers: new Set(), anonymous: 0 }));
      row.counts.set(answer, (row.counts.get(answer) ?? 0) + 1);
      if (e.tester !== undefined) row.testers.add(e.tester);
      else row.anonymous++;
    }
  }
  return [...rows.values()].map((r) => {
    const answers = [...r.counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    return { game: r.game, question: r.question, answers, total: answers.reduce((n, [, c]) => n + c, 0), testers: r.testers.size + r.anonymous };
  });
}

/**
 * The feedback as one page of Markdown, written to be read rather than
 * sorted: the totals, a row per game, a row per build (was that thumbs-down
 * before or after the fix?), then every note with the context that explains
 * it, thumbs-down first because those are the ones to act on. It leaves the
 * per-browser tester ids out; a name is there only when the tester set one.
 * The `?feedback` page copies it and `npm run feedback` prints it.
 */
export function feedbackDigest(all: readonly FeedbackEntry[], options: DigestOptions = {}): string {
  const name = options.gameName ?? ((id: string) => id);
  const entries = all
    .filter((e) => (options.since === undefined || e.ts >= options.since) && (options.game === undefined || e.game === options.game))
    .sort((a, b) => a.ts - b.ts);
  const scope = [
    options.game === undefined ? '' : ` for ${name(options.game)}`,
    options.since === undefined ? '' : ` since ${day(options.since)}`,
  ].join('');
  const lines: string[] = [`# Trystero playtest feedback${scope}`, ''];
  if (entries.length === 0) return [...lines, 'No feedback yet.', ''].join('\n');

  const { total, byGame } = summarizeFeedback(entries);
  const votes = total.up + total.down;
  lines.push(
    `${votes} vote${votes === 1 ? '' : 's'} from ${total.testers} tester${total.testers === 1 ? '' : 's'}, ` +
      `${day(entries[0]!.ts)} to ${day(total.last)}: ${total.up} up, ${total.down} down (${liked(total)} liked), ` +
      `${total.comments} with a note.`,
    '',
    '## By game',
    '',
    '| Game | Up | Down | Liked | Notes | Testers |',
    '| --- | ---: | ---: | ---: | ---: | ---: |',
    ...byGame.map((g) => `| ${name(g.game)} | ${g.up} | ${g.down} | ${liked(g)} | ${g.comments} | ${g.testers} |`),
    '',
    '## By build',
    '',
    '| Build | Up | Down | Liked | Last vote |',
    '| --- | ---: | ---: | ---: | --- |',
    ...[...grouped(entries, (e) => e.build ?? 'unknown')]
      .map(([build, list]) => ({ build, ...tally(list) }))
      .sort((a, b) => b.last - a.last)
      .map((b) => `| ${quoted(b.build)} | ${b.up} | ${b.down} | ${liked(b)} | ${day(b.last)} |`),
    '',
  );

  const asked = tallyAnswers(entries);
  if (asked.length > 0) {
    lines.push('## Beta questions', '');
    for (const q of asked) {
      const wording = options.question?.(q.game, q.question) ?? q.question;
      const share = q.answers.map(([a, c]) => `${quoted(a)} ${c} (${Math.round((100 * c) / q.total)}%)`).join(', ');
      lines.push(`- ${name(q.game)}, "${quoted(wording)}": ${share}. ${q.total} answer${q.total === 1 ? '' : 's'} from ${q.testers} tester${q.testers === 1 ? '' : 's'}.`);
    }
    lines.push('');
  }

  const notes = entries.filter((e) => e.comment !== undefined).reverse();
  const section = (title: string, list: readonly FeedbackEntry[]): void => {
    if (list.length === 0) return;
    lines.push(`## ${title}`, '');
    for (const e of list) {
      const context = [
        name(e.game),
        e.hand === undefined ? e.kind : `${e.kind} ${e.hand}`,
        tableOf(e),
        ...(e.scores === undefined ? [] : [`scores ${e.scores.join(' ')}${e.seat === undefined ? '' : ` (seat ${e.seat})`}`]),
        ...Object.entries(e.options ?? {}).map(([k, v]) => `${k}=${String(v)}`),
        ...Object.entries(e.answers ?? {}).map(([k, v]) => `${k}: ${v}`),
        ...(e.build === undefined ? [] : [e.build]),
        ...(e.name === undefined ? [] : [e.name]),
        day(e.ts),
      ].map(quoted);
      lines.push(`- "${quoted(e.comment!)}" (${context.join(', ')})`);
    }
    lines.push('');
  };
  section('Thumbs down, with a note (newest first)', notes.filter((e) => e.verdict === 'down'));
  section('Thumbs up, with a note (newest first)', notes.filter((e) => e.verdict === 'up'));
  section('Notes without a thumb (newest first)', notes.filter((e) => e.verdict === 'none'));
  const silent = entries.filter((e) => e.verdict === 'down' && e.comment === undefined).length;
  if (silent > 0) lines.push(`${silent} thumbs down came without a note.`, '');
  return lines.join('\n');
}
