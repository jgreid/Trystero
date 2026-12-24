// Friends boards on the Worker: the DailyLeague Durable Object and the
// /api/daily/leagues routes in front of it — starting a board (a fresh code,
// name validated), posting a day's result (first one counts, a repeat is set aside without an error;
// unknown board 404; the member cap; a day out of range; bad bodies), the
// standings (names only until you've played: no scores, the week leaves today
// out), the weekly table, pruning old days, origin and rate limits, and the
// shared validators in src/wire/dailyLeague.ts; and a daily hand (Hearts,
// Spades) on the same board: a table of its own, the figure worked out by the
// Worker, its own first-of-the-day rule, streak and waiting list. And the play
// of a Bridge board (how it was bid and played): kept with the result, handed
// back on today's rows to someone who has played, never before, and refused
// when it is not a record.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker, { LEAGUE_LIMIT, leagueLimiter, type Env } from '../../worker/src/app.js';
import { DailyLeague } from '../../worker/src/DailyLeague.js';
import {
  KEEP_DAYS,
  LEAGUE_CODE_RE,
  MAX_LEAGUE_MEMBERS,
  cleanName,
  dayAcceptable,
  leagueCode,
  normalizeCode,
  parseLeagueResult,
  type LeagueStandings,
} from '../../src/wire/dailyLeague.js';
import { addDays } from '../../src/wire/dayKeys.js';

class FakeStorage {
  readonly map = new Map<string, unknown>();
  async get<T>(key: string): Promise<T | undefined> {
    const v = this.map.get(key);
    return v === undefined ? undefined : (structuredClone(v) as T);
  }
  async put(keyOrEntries: string | Record<string, unknown>, value?: unknown): Promise<void> {
    if (typeof keyOrEntries === 'string') this.map.set(keyOrEntries, structuredClone(value));
    else for (const [k, v] of Object.entries(keyOrEntries)) this.map.set(k, structuredClone(v));
  }
  async list<T>(opts: { prefix?: string; start?: string; end?: string }): Promise<Map<string, T>> {
    const out = new Map<string, T>();
    for (const [k, v] of [...this.map].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
      if (opts.prefix !== undefined && !k.startsWith(opts.prefix)) continue;
      if (opts.start !== undefined && k < opts.start) continue;
      if (opts.end !== undefined && k >= opts.end) continue;
      out.set(k, structuredClone(v) as T);
    }
    return out;
  }
  async delete(keys: string[]): Promise<number> {
    let n = 0;
    for (const k of keys) if (this.map.delete(k)) n++;
    return n;
  }
}

const UI = 'https://trystero.pages.dev';
const TODAY = '2026-12-09'; // a Wednesday
const MONDAY = '2026-12-07';

function setup(bound = true) {
  const rooms = new Map<string, { league: DailyLeague; storage: FakeStorage }>();
  const ns = {
    idFromName: (name: string) => ({ name }),
    get: (id: { name: string }) => ({
      fetch: (req: Request) => {
        let room = rooms.get(id.name);
        if (room === undefined) {
          const storage = new FakeStorage();
          room = { storage, league: new DailyLeague({ storage } as unknown as DurableObjectState) };
          rooms.set(id.name, room);
        }
        return room.league.fetch(req);
      },
    }),
  };
  const env = {
    MATCH_ROOM: {} as Env['MATCH_ROOM'],
    ...(bound ? { DAILY_LEAGUE: ns as unknown as DurableObjectNamespace } : {}),
    ALLOWED_ORIGINS: UI,
  } as Env;
  return { env, rooms };
}

function req(path: string, { method = 'GET', body, origin = UI as string | null, ip = '203.0.113.9' }: { method?: string; body?: unknown; origin?: string | null; ip?: string } = {}) {
  const headers = new Headers({ 'Content-Type': 'application/json', 'CF-Connecting-IP': ip });
  if (origin !== null) headers.set('Origin', origin);
  return new Request(`https://w.example${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  });
}

const result = (over: Record<string, unknown> = {}) => ({
  tester: 't-alice-0001',
  name: 'Alice',
  day: TODAY,
  number: 5,
  imps: 2.3,
  against: 'field',
  nsScore: 420,
  contract: '4♠ by S',
  result: '=',
  streak: 3,
  ...over,
});

async function start(env: Env, name = "Jeff's table"): Promise<string> {
  const res = await worker.fetch(req('/api/daily/leagues', { method: 'POST', body: { name } }), env);
  expect(res.status).toBe(200);
  const body = (await res.json()) as { code: string; name: string };
  expect(body.name).toBe(name);
  return body.code;
}

const postResult = (env: Env, code: string, over: Record<string, unknown> = {}) =>
  worker.fetch(req(`/api/daily/leagues/${code}/results`, { method: 'POST', body: result(over) }), env);

async function board(env: Env, code: string, me = 't-alice-0001', day = TODAY, game = ''): Promise<LeagueStandings> {
  const res = await worker.fetch(req(`/api/daily/leagues/${code}?day=${day}&me=${me}${game ? `&game=${game}` : ''}`), env);
  expect(res.status).toBe(200);
  expect(res.headers.get('Access-Control-Allow-Origin')).toBe(UI);
  return (await res.json()) as LeagueStandings;
}

beforeEach(() => {
  leagueLimiter.reset();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T15:00:00Z`));
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('starting a board', () => {
  it('mints a code and names the board; a bad name is refused', async () => {
    const { env, rooms } = setup();
    const code = await start(env);
    expect(code).toMatch(LEAGUE_CODE_RE);
    expect([...rooms.keys()]).toEqual([`league:${code}`]);
    expect((await worker.fetch(req('/api/daily/leagues', { method: 'POST', body: { name: '  ' } }), env)).status).toBe(400);
    expect((await worker.fetch(req('/api/daily/leagues', { method: 'POST', body: 'nope' }), env)).status).toBe(400);
    expect((await worker.fetch(req('/api/daily/leagues'), env)).status).toBe(405);
  });

  it('is absent without the binding, and refuses other origins', async () => {
    expect((await worker.fetch(req('/api/daily/leagues', { method: 'POST', body: { name: 'x' } }), setup(false).env)).status).toBe(404);
    const { env } = setup();
    const res = await worker.fetch(req('/api/daily/leagues', { method: 'POST', body: { name: 'x' }, origin: 'https://evil.example' }), env);
    expect(res.status).toBe(403);
  });
});

describe('posting results', () => {
  it('keeps the first result of the day and sets a second aside, without an error status', async () => {
    const { env } = setup();
    const code = await start(env);
    expect((await postResult(env, code)).status).toBe(204);
    const again = await postResult(env, code, { imps: 12, contract: '6♠ by S', result: '+1' });
    // Not a 409: the browser printed that as a console error on every revisit.
    expect(again.status).toBe(204);
    const s = await board(env, code);
    expect(s.today).toEqual([{ name: 'Alice', imps: 2.3, against: 'field', nsScore: 420, contract: '4♠ by S', result: '=', you: true }]);
  });

  it('404s an unknown or malformed board, so guessing codes finds nothing', async () => {
    const { env } = setup();
    expect((await postResult(env, 'ABCDEFGH')).status).toBe(404);
    expect((await postResult(env, 'abc')).status).toBe(404);
    expect((await worker.fetch(req(`/api/daily/leagues/ABCDEFGH?day=${TODAY}`), env)).status).toBe(404);
  });

  it('refuses a day too far off and malformed bodies', async () => {
    const { env } = setup();
    const code = await start(env);
    expect((await postResult(env, code, { day: addDays(TODAY, 2) })).status).toBe(400);
    expect((await postResult(env, code, { day: addDays(TODAY, -9) })).status).toBe(400);
    expect((await postResult(env, code, { day: addDays(TODAY, -6) })).status).toBe(204); // backfill this week
    expect((await postResult(env, code, { imps: 99 })).status).toBe(400);
    expect((await postResult(env, code, { tester: 'x' })).status).toBe(400);
    const big = await worker.fetch(req(`/api/daily/leagues/${code}/results`, { method: 'POST', body: 'x'.repeat(2000) }), env);
    expect(big.status).toBe(413);
  });

  it('caps a board at MAX_LEAGUE_MEMBERS players', async () => {
    const { env } = setup();
    const code = await start(env);
    for (let i = 0; i < MAX_LEAGUE_MEMBERS; i++) {
      leagueLimiter.reset();
      expect((await postResult(env, code, { tester: `t-player-${String(i).padStart(4, '0')}`, name: `P${i}` })).status).toBe(204);
    }
    leagueLimiter.reset();
    expect((await postResult(env, code, { tester: 't-one-too-many', name: 'Late' })).status).toBe(507);
    // A member already on the board still posts.
    expect((await postResult(env, code, { tester: 't-player-0000', day: addDays(TODAY, -1) })).status).toBe(204);
  });

  it('prunes results older than KEEP_DAYS', async () => {
    const { env, rooms } = setup();
    const code = await start(env);
    const storage = rooms.get(`league:${code}`)!.storage;
    const old = addDays(TODAY, -KEEP_DAYS - 3);
    storage.map.set(`r:${old}:t-alice-0001`, result({ day: old, ts: 1 }));
    expect((await postResult(env, code)).status).toBe(204);
    expect(storage.map.has(`r:${old}:t-alice-0001`)).toBe(false);
    expect(storage.map.has(`r:${TODAY}:t-alice-0001`)).toBe(true);
  });

  it('rate-limits per IP', async () => {
    const { env } = setup();
    const code = await start(env);
    for (let i = 1; i < LEAGUE_LIMIT; i++) await worker.fetch(req(`/api/daily/leagues/${code}?day=${TODAY}`), env);
    expect((await worker.fetch(req(`/api/daily/leagues/${code}?day=${TODAY}`), env)).status).toBe(429);
  });
});

describe('standings', () => {
  async function week(env: Env, code: string) {
    // Monday: Alice +3, Bob −1. Tuesday: Alice −2, Bob +4, Cy +1. Today: Bob +5.
    const rows: Record<string, unknown>[] = [
      { day: MONDAY, imps: 3 },
      { day: MONDAY, imps: -1, tester: 't-bob-00001', name: 'Bob' },
      { day: '2026-12-08', imps: -2 },
      { day: '2026-12-08', imps: 4, tester: 't-bob-00001', name: 'Bob' },
      { day: '2026-12-08', imps: 1, tester: 't-cy-000001', name: 'Cy', streak: 1 },
      { day: TODAY, imps: 5, tester: 't-bob-00001', name: 'Bob', streak: 7, contract: '3NT by N', result: '+1', nsScore: 430 },
      // Last week's Sunday: outside this week's table.
      { day: '2026-12-06', imps: 20, tester: 't-cy-000001', name: 'Cy' },
    ];
    for (const r of rows) expect((await postResult(env, code, r)).status).toBe(204);
  }

  it('shows names only until you have played today, and leaves today out of the week', async () => {
    const { env } = setup();
    const code = await start(env);
    await week(env, code);
    const before = await board(env, code);
    expect(before).toMatchObject({ name: "Jeff's table", day: TODAY, youPlayed: false, played: ['Bob'], today: null, weekStart: MONDAY });
    expect(before.waiting).toEqual(['Alice', 'Cy']);
    // Bob's +5 today isn't in his total yet: 3 = −1 + 4.
    expect(before.week.map((r) => [r.name, r.imps, r.boards])).toEqual([
      ['Bob', 3, 2],
      ['Alice', 1, 2],
      ['Cy', 1, 1],
    ]);
    expect(JSON.stringify(before)).not.toContain('3NT');
    expect(JSON.stringify(before)).not.toContain('t-bob');
  });

  it('shows today best first and the full week once you have played', async () => {
    const { env } = setup();
    const code = await start(env);
    await week(env, code);
    expect((await postResult(env, code, { imps: -0.5, nsScore: 400, streak: 4 })).status).toBe(204);
    const s = await board(env, code);
    expect(s.youPlayed).toBe(true);
    expect(s.today!.map((r) => [r.name, r.imps, r.you ?? false])).toEqual([
      ['Bob', 5, false],
      ['Alice', -0.5, true],
    ]);
    expect(s.week.map((r) => [r.name, r.imps, r.boards, r.streak])).toEqual([
      ['Bob', 8, 3, 7],
      ['Cy', 1, 1, 1],
      ['Alice', 0.5, 3, 4],
    ]);
    expect(s.waiting).toEqual(['Cy']);
  });

  it('hands back how a board was played only to someone who has played it', async () => {
    const { env } = setup();
    const code = await start(env);
    const bobs = '1NPP3NPPP|4SKS2S7S';
    expect((await postResult(env, code, { tester: 't-bob-000001', name: 'Bob', imps: 5, play: bobs })).status).toBe(204);
    // Alice has not played: Bob's name, and nothing of his cards.
    const before = await board(env, code);
    expect(before.today).toBeNull();
    expect(JSON.stringify(before)).not.toContain('4SKS');
    // She plays (from a browser that keeps no record): his play comes with his row, hers has none.
    expect((await postResult(env, code, { imps: 1 })).status).toBe(204);
    const after = await board(env, code);
    expect(after.today!.map((r) => [r.name, r.play])).toEqual([
      ['Bob', bobs],
      ['Alice', undefined],
    ]);
    // Someone who is not on the board at all is told no more than Alice was.
    expect(JSON.stringify(await board(env, code, 't-nobody-0001'))).not.toContain('4SKS');
  });

  it('refuses a play that is not a record, and keeps a daily hand’s row without one', async () => {
    const { env } = setup();
    const code = await start(env);
    for (const play of ['PPPP', 'P|AS<b>', 7, `${'P'.repeat(81)}|`, null]) {
      const res = await postResult(env, code, { play });
      expect(res.status, String(play)).toBe(400);
      expect(await res.text()).toBe('bad play');
    }
    const hand = parseLeagueResult(result({ game: 'hearts', beaten: 5, tied: 1, tables: 8, nsScore: 4, play: 'PPPP|' }));
    expect(hand.ok && 'play' in hand.value).toBe(false);
  });

  it('keeps a member’s latest streak when an older day is backfilled, and takes a new name', async () => {
    const { env } = setup();
    const code = await start(env);
    await postResult(env, code, { streak: 9 });
    await postResult(env, code, { day: MONDAY, streak: 1, name: 'Alice B' });
    const s = await board(env, code);
    expect(s.week).toEqual([{ name: 'Alice B', imps: 4.6, boards: 2, streak: 9, you: true }]);
  });

  it('needs a day', async () => {
    const { env } = setup();
    const code = await start(env);
    expect((await worker.fetch(req(`/api/daily/leagues/${code}`), env)).status).toBe(400);
    expect((await worker.fetch(req(`/api/daily/leagues/${code}`, { method: 'DELETE' }), env)).status).toBe(405);
  });
});

describe('a daily hand on the same board', () => {
  const hand = (over: Record<string, unknown> = {}) => ({ game: 'hearts', nsScore: 6, beaten: 5, tied: 1, tables: 8, imps: 99, contract: null, result: null, streak: 2, ...over });

  it('keeps a table per game: a hand never shows on the Bridge board, nor Bridge on the hand’s', async () => {
    const { env } = setup();
    const code = await start(env);
    expect((await postResult(env, code)).status).toBe(204);
    expect((await postResult(env, code, hand())).status).toBe(204);
    expect((await postResult(env, code, hand({ game: 'spades', nsScore: 71, beaten: 2, tied: 0 }))).status).toBe(204);
    const bridge = await board(env, code);
    expect(bridge.game).toBeUndefined();
    expect(bridge.today).toHaveLength(1);
    expect(bridge.today![0]).toMatchObject({ imps: 2.3, contract: '4♠ by S' });
    const hearts = await board(env, code, 't-alice-0001', TODAY, 'hearts');
    expect(hearts.game).toBe('hearts');
    // The figure is the Worker's own sum (5 beaten and half of 1 tied), not the 99 that was sent.
    expect(hearts.today).toEqual([{ name: 'Alice', imps: 5.5, against: 'field', nsScore: 6, contract: null, result: null, beaten: 5, tied: 1, tables: 8, you: true }]);
    expect(hearts.week).toEqual([{ name: 'Alice', imps: 5.5, boards: 1, streak: 2, you: true }]);
    const spades = await board(env, code, 't-alice-0001', TODAY, 'spades');
    expect(spades.today![0]).toMatchObject({ imps: 2, nsScore: 71 });
  });

  it('counts the first hand of the day, per game, and hides scores until you have played that game', async () => {
    const { env, rooms } = setup();
    const code = await start(env);
    expect((await postResult(env, code, hand())).status).toBe(204);
    expect((await postResult(env, code, hand({ beaten: 8, tied: 0 }))).status).toBe(204);
    expect((await postResult(env, code, hand({ tester: 't-bob-000001', name: 'Bob', beaten: 7, tied: 0 }))).status).toBe(204);
    expect([...rooms.get(`league:${code}`)!.storage.map.keys()].filter((k) => k.startsWith('r:')).sort()).toEqual([
      `r:${TODAY}:t-alice-0001:hearts`,
      `r:${TODAY}:t-bob-000001:hearts`,
    ]);
    const mine = await board(env, code, 't-alice-0001', TODAY, 'hearts');
    expect(mine.today!.map((r) => [r.name, r.beaten])).toEqual([['Bob', 7], ['Alice', 5]]);
    // Carol has played today's Bridge board but not the hand: names only.
    await postResult(env, code, { tester: 't-carol-00001', name: 'Carol' });
    const carols = await board(env, code, 't-carol-00001', TODAY, 'hearts');
    expect(carols.youPlayed).toBe(false);
    expect(carols.today).toBeNull();
    expect(carols.played).toEqual(['Alice', 'Bob']);
    expect(carols.week).toEqual([]);
  });

  it('waits only for those who play that game, and keeps a streak per game', async () => {
    const { env } = setup();
    const code = await start(env);
    const yesterday = addDays(TODAY, -1);
    await postResult(env, code, { streak: 9 }); // Alice: Bridge only, today
    await postResult(env, code, hand({ tester: 't-bob-000001', name: 'Bob', day: yesterday, streak: 4 })); // Bob: Hearts only, yesterday
    const hearts = await board(env, code, 't-alice-0001', TODAY, 'hearts');
    expect(hearts.waiting).toEqual(['Bob']);
    const bridge = await board(env, code);
    expect(bridge.waiting).toEqual([]);
    expect(bridge.week).toMatchObject([{ name: 'Alice', streak: 9 }]);
    await postResult(env, code, hand({ tester: 't-bob-000001', name: 'Bob', streak: 5 }));
    await postResult(env, code, hand());
    expect((await board(env, code, 't-alice-0001', TODAY, 'hearts')).week).toMatchObject([
      { name: 'Bob', imps: 11, boards: 2, streak: 5 },
      { name: 'Alice', imps: 5.5, boards: 1, streak: 2 },
    ]);
    // Alice's Bridge streak is untouched by her hand.
    expect((await board(env, code)).week).toMatchObject([{ name: 'Alice', streak: 9 }]);
  });

  it('refuses a hand that does not add up', () => {
    expect(parseLeagueResult(result(hand()))).toMatchObject({ ok: true, value: { game: 'hearts', imps: 5.5, contract: null } });
    expect(parseLeagueResult(result(hand({ game: 'whist' })))).toEqual({ ok: false, error: 'bad game' });
    expect(parseLeagueResult(result(hand({ beaten: 8, tied: 1 })))).toEqual({ ok: false, error: 'bad standing' });
    expect(parseLeagueResult(result(hand({ tables: 40 })))).toEqual({ ok: false, error: 'bad standing' });
    expect(parseLeagueResult(result(hand({ nsScore: 99_999 })))).toEqual({ ok: false, error: 'bad score' });
  });
});

describe('shared validators', () => {
  it('mints and normalizes codes', () => {
    expect(leagueCode(new Uint8Array([0, 1, 2, 3, 31, 32, 33, 255]))).toBe('0123Z01Z');
    expect(normalizeCode(' abcd-efgh ')).toBeNull();
    expect(normalizeCode('abcdefgh')).toBe('ABCDEFGH');
    expect(normalizeCode('o1lI2345')).toBe('01112345');
    expect(normalizeCode('UUUUUUUU')).toBeNull();
  });

  it('cleans names and bounds results', () => {
    expect(cleanName('  Ana\u0007  ')).toBe('Ana');
    expect(cleanName('x'.repeat(40))).toHaveLength(24);
    expect(cleanName(7)).toBeNull();
    expect(parseLeagueResult(result({ contract: null }))).toEqual({ ok: false, error: 'bad contract' });
    expect(parseLeagueResult(result({ contract: null, result: null }))).toMatchObject({ ok: true });
    expect(parseLeagueResult(result({ imps: 1.2345 }))).toMatchObject({ ok: true, value: { imps: 1.2 } });
    expect(parseLeagueResult(result({ against: 'bots' }))).toEqual({ ok: false, error: 'bad against' });
  });

  it('accepts a day from a week back to a day ahead', () => {
    const now = Date.parse(`${TODAY}T15:00:00Z`);
    expect(dayAcceptable(TODAY, now)).toBe(true);
    expect(dayAcceptable(addDays(TODAY, 1), now)).toBe(true);
    expect(dayAcceptable(addDays(TODAY, -7), now)).toBe(true);
    expect(dayAcceptable(addDays(TODAY, -9), now)).toBe(false);
    expect(dayAcceptable('2026-13-45x', now)).toBe(false);
  });
});
