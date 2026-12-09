// Friends boards on the Worker: the DailyLeague Durable Object and the
// /api/daily/leagues routes in front of it — starting a board (a fresh code,
// name validated), posting a day's result (first one counts, a repeat is set aside without an error;
// unknown board 404; the member cap; a day out of range; bad bodies), the
// standings (names only until you've played: no scores, the week leaves today
// out), the weekly table, pruning old days, origin and rate limits, and the
// shared validators in src/wire/dailyLeague.ts.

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

async function board(env: Env, code: string, me = 't-alice-0001', day = TODAY): Promise<LeagueStandings> {
  const res = await worker.fetch(req(`/api/daily/leagues/${code}?day=${day}&me=${me}`), env);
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
