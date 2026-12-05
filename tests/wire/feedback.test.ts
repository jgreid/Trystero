// Playtest feedback's shared module (src/wire/feedback.ts): what parseFeedback
// accepts and refuses (every field bounded), the per-game / per-table
// summary the admin page shows, and the CSV export (quoting, and a note can't
// become a spreadsheet formula).

import { describe, expect, it } from 'vitest';
import {
  MAX_FEEDBACK_COMMENT,
  feedbackCsv,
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
