// Playtest feedback's shared module (src/wire/feedback.ts): what parseFeedback
// accepts and refuses (every field bounded), the per-game / per-table
// summary the admin page shows, and the CSV export (quoting, and a note can't
// become a spreadsheet formula).

import { describe, expect, it } from 'vitest';
import {
  MAX_FEEDBACK_COMMENT,
  feedbackCsv,
  feedbackDigest,
  parseFeedback,
  summarizeFeedback,
  tableOf,
  type FeedbackEntry,
} from '../../src/wire/feedback.js';

const base = { id: 'f-0123456789', kind: 'hand', verdict: 'up', game: 'hearts', mode: 'local' } as const;

describe('parseFeedback', () => {
  it('accepts a full submission and drops unknown fields', () => {
    const r = parseFeedback({
      ...base,
      comment: '  loved the moon shot  ',
      seats: ['human', 'tactician', 'tactician', 'strategist'],
      options: { target: 100, system: 'sa', replay: false },
      seat: 0,
      hand: 3,
      handScores: [0, 26, 0, 0],
      scores: [10, 40, 22, 5],
      tester: 't-abc12345',
      name: 'Pat',
      build: '3.0.0 (abc1234)',
      sneaky: 'dropped',
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.comment).toBe('loved the moon shot');
    expect(r.value.options).toEqual({ target: 100, system: 'sa', replay: false });
    expect('sneaky' in r.value).toBe(false);
  });

  it('a blank note is no note', () => {
    const r = parseFeedback({ ...base, comment: '   ', name: ' ' });
    expect(r.ok && r.value.comment === undefined && r.value.name === undefined).toBe(true);
  });

  it.each([
    ['not an object', 'nope'],
    ['short id', { ...base, id: 'x' }],
    ['id with odd characters', { ...base, id: 'f-01234567/../' }],
    ['bad kind', { ...base, kind: 'trick' }],
    ['bad verdict', { ...base, verdict: 'meh' }],
    ['bad game', { ...base, game: 'hearts; drop' }],
    ['bad mode', { ...base, mode: 'lan' }],
    ['long note', { ...base, comment: 'x'.repeat(MAX_FEEDBACK_COMMENT + 1) }],
    ['five seats', { ...base, seats: ['human', 'a', 'b', 'c', 'd'] }],
    ['an object option', { ...base, options: { nested: { a: 1 } } }],
    ['too many options', { ...base, options: Object.fromEntries(Array.from({ length: 13 }, (_, i) => [`k${i}`, i])) }],
    ['seat out of range', { ...base, seat: 4 }],
    ['non-finite score', { ...base, scores: [Infinity] }],
    ['long name', { ...base, name: 'n'.repeat(65) }],
  ])('refuses %s', (_label, body) => {
    expect(parseFeedback(body).ok).toBe(false);
  });
});

const entry = (over: Partial<FeedbackEntry>): FeedbackEntry => ({ ...base, ts: 1_000, ...over });

describe('summarizeFeedback', () => {
  it('tallies per game and per table, most votes first, counting testers', () => {
    const entries = [
      entry({ id: 'f-a0000001', tester: 't-1', seats: ['human', 'tactician', 'tactician', 'tactician'] }),
      entry({ id: 'f-a0000002', tester: 't-1', verdict: 'down', comment: 'slow', seats: ['human', 'tactician', 'tactician', 'tactician'] }),
      entry({ id: 'f-a0000003', tester: 't-2', seats: ['human', 'strategist', 'strategist', 'strategist'], ts: 5_000 }),
      entry({ id: 'f-a0000004', game: 'spades', mode: 'remote', options: { bots: 2 } }),
    ];
    const s = summarizeFeedback(entries);
    expect(s.total).toEqual({ up: 3, down: 1, comments: 1, testers: 3, last: 5_000 });
    expect(s.byGame.map((g) => [g.game, g.up, g.down, g.testers])).toEqual([
      ['hearts', 2, 1, 2],
      ['spades', 1, 0, 1],
    ]);
    expect(s.byTable[0]).toMatchObject({ game: 'hearts', table: 'human,tactician,tactician,tactician', up: 1, down: 1 });
    expect(s.byTable.map((g) => g.table)).toContain('remote, 2 bots');
  });

  it('tableOf names a remote table by its bot count', () => {
    expect(tableOf(entry({ mode: 'remote', options: { bots: 1 } }))).toBe('remote, 1 bot');
    expect(tableOf(entry({ mode: 'remote' }))).toBe('remote');
    expect(tableOf(entry({ mode: 'daily' }))).toBe('daily');
  });
});

describe('feedbackCsv', () => {
  it('has a header, quotes commas and quotes, and defuses formulas', () => {
    const csv = feedbackCsv([
      entry({ id: 'f-b0000002', ts: 2_000, comment: '=HYPERLINK("x")', handScores: [-10, 5] }),
      entry({ id: 'f-b0000001', ts: 1_000, comment: 'fun, "really"', options: { target: 100, system: 'sa' } }),
    ]);
    const lines = csv.trim().split('\n');
    expect(lines[0]!.startsWith('time,game,kind,verdict,comment')).toBe(true);
    // Oldest first.
    expect(lines[1]).toContain('"fun, ""really"""');
    expect(lines[1]).toContain('target=100; system=sa');
    expect(lines[2]).toContain(`"'=HYPERLINK(""x"")"`);
    // A score list keeps its minus sign.
    expect(lines[2]).toContain(',-10 5,');
  });
});

describe('feedbackDigest', () => {
  const entries = [
    entry({ id: 'f-c0000001', ts: Date.UTC(2026, 11, 10), tester: 't-1', build: '4.4.1 (aaa1111)' }),
    entry({
      id: 'f-c0000002',
      ts: Date.UTC(2026, 11, 12),
      tester: 't-2',
      verdict: 'down',
      comment: 'the bots | pass <b>badly</b>\n[see](http://x)',
      hand: 3,
      seat: 0,
      scores: [10, 40, 22, 5],
      seats: ['human', 'tactician', 'tactician', 'tactician'],
      options: { target: 100 },
      name: 'Pat',
      build: '4.4.2 (bbb2222)',
    }),
    entry({ id: 'f-c0000003', ts: Date.UTC(2026, 11, 14), tester: 't-2', game: 'spades', comment: 'lovely', build: '4.4.2 (bbb2222)' }),
    entry({ id: 'f-c0000004', ts: Date.UTC(2026, 11, 15), tester: 't-secret-id', game: 'spades', verdict: 'down' }),
  ];

  it('gives the totals, a row per game and per build, and the notes with thumbs down first', () => {
    const text = feedbackDigest(entries, { gameName: (id) => (id === 'hearts' ? 'Hearts' : 'Spades') });
    expect(text).toContain('4 votes from 3 testers, 2026-12-10 to 2026-12-15: 2 up, 2 down (50% liked), 2 with a note.');
    expect(text).toContain('| Hearts | 1 | 1 | 50% | 1 | 2 |');
    expect(text).toContain('| Spades | 1 | 1 | 50% | 1 | 2 |');
    // Builds newest first; an entry without one is "unknown".
    const builds = text.split('\n').filter((l) => /^\| (4\.|unknown)/.test(l)).map((l) => l.split('|')[1]!.trim());
    expect(builds).toEqual(['unknown', '4.4.2 (bbb2222)', '4.4.1 (aaa1111)']);
    expect(text.indexOf('## Thumbs down')).toBeLessThan(text.indexOf('## Thumbs up'));
    expect(text).toContain('(Hearts, hand 3, human,tactician,tactician,tactician, scores 10 40 22 5 (seat 0), target=100, 4.4.2 (bbb2222), Pat, 2026-12-12)');
    expect(text).toContain('1 thumbs down came without a note.');
  });

  it("keeps a tester's note on one line with its markup defused, and leaves tester ids out", () => {
    const text = feedbackDigest(entries);
    expect(text).toContain('- "the bots \\| pass \\<b\\>badly\\</b\\> \\[see\\](http://x)" (');
    expect(text).not.toContain('t-secret-id');
  });

  it('narrows to a game and a start date, and says so', () => {
    const text = feedbackDigest(entries, { game: 'spades', since: Date.UTC(2026, 11, 15) });
    expect(text).toContain('# Trystero playtest feedback for spades since 2026-12-15');
    expect(text).toContain('1 vote from 1 tester,');
    expect(text).not.toContain('lovely');
  });

  it('says so when there is nothing', () => {
    expect(feedbackDigest([])).toBe('# Trystero playtest feedback\n\nNo feedback yet.\n');
  });
});
