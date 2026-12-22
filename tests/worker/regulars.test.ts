// Claude-powered regulars on the Worker: the two routes (worker/src/regulars.ts)
// and the spend meter behind them (worker/src/SpendMeter.ts), with the call to
// Claude replaced by a fake. Covers: no key or no meter means no route; origin,
// rate limit, body and shape checks; a reply reaches the browser cut to shape;
// the day's ceiling refuses a call BEFORE it is made and is never passed; one
// address cannot take more than its share; a call that failed unbilled gives
// its reservation back and one that may have been billed keeps it; the meter
// forgets yesterday; and the Claude seat only ever returns a legal card.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import worker, { REGULARS_LIMIT, regularsLimiter, type Env } from '../../worker/src/app.js';
import { CLIENT_SHARE, SPEND_DAY_PREFIX, SpendMeter } from '../../worker/src/SpendMeter.js';
import { dailyCapMicros, regularsDeps, regularsEnabled } from '../../worker/src/regulars.js';
import { NothingBilled, type Talk, type TalkCall } from '../../src/server/claudeTalk.js';
import { PYNCHON_NAMES } from '../../src/bots/regulars.js';
import { DEFAULT_REGULARS_MODEL, DEFAULT_SEAT_MODEL } from '../../src/wire/regulars.js';

class FakeStorage {
  readonly map = new Map<string, unknown>();
  async get<T>(key: string): Promise<T | undefined> {
    return this.map.get(key) as T | undefined;
  }
  async put(key: string, value: unknown): Promise<void> {
    this.map.set(key, value);
  }
  async list<T>(opts: { start?: string; end?: string }): Promise<Map<string, T>> {
    const out = new Map<string, T>();
    for (const [k, v] of this.map) if ((opts.start === undefined || k >= opts.start) && (opts.end === undefined || k < opts.end)) out.set(k, v as T);
    return out;
  }
  async delete(keys: string[]): Promise<number> {
    let n = 0;
    for (const k of keys) if (this.map.delete(k)) n++;
    return n;
  }
}

const UI = 'https://trystero.pages.dev';
const [A, B, C] = PYNCHON_NAMES as unknown as [string, string, string];

function setup(vars: Partial<Env> = {}) {
  const storage = new FakeStorage();
  const meter = new SpendMeter({ storage } as unknown as DurableObjectState);
  const ns = { idFromName: (name: string) => ({ name }), get: () => ({ fetch: (r: Request) => meter.fetch(r) }) };
  const env = {
    MATCH_ROOM: {} as Env['MATCH_ROOM'],
    ALLOWED_ORIGINS: UI,
    ANTHROPIC_API_KEY: 'test-key',
    SPEND_METER: ns as unknown as DurableObjectNamespace,
    ...vars,
  } as Env;
  const spent = () => [...storage.map].filter(([k]) => k.startsWith(SPEND_DAY_PREFIX)).reduce((a, [, v]) => a + (v as number), 0);
  return { env, storage, spent };
}

function post(path: string, body: unknown, { origin = UI as string | null, ip = '203.0.113.9', method = 'POST' } = {}) {
  const headers = new Headers({ 'Content-Type': 'application/json', 'CF-Connecting-IP': ip });
  if (origin !== null) headers.set('Origin', origin);
  return new Request(`https://w.example${path}`, { method, headers, ...(method === 'POST' ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}) });
}

const MATCH = {
  game: 'hearts',
  regular: A,
  day: '2026-12-22',
  daysSince: null,
  record: { wins: 0, losses: 1, ties: 0 },
  standing: [
    { name: 'You', role: 'you', score: 60, won: false },
    { name: A, role: 'opponent', score: 30, won: true },
    { name: B, role: 'opponent', score: 70, won: false },
    { name: C, role: 'opponent', score: 100, won: false },
  ],
  hands: ['Hand 1. You: +4. Them: +22.'],
  notes: [],
};
const MOVE = { game: 'hearts', players: 4, hand: ['QS', '10H'], legal: ['10H', 'QS'], tricks: [], scores: [0, 0, 0, 0], target: 100 };
const REPLY = { closing: 'A fair night. You kept the queen home.', notes: ['2026-12-22, Hearts: you finished second.'], soon: 'Back so soon?', later: 'Look who it is.' };

let calls: TalkCall[] = [];
const realTalk = regularsDeps.talk;
const answer = (output: unknown, tokens = { inputTokens: 900, outputTokens: 200 }): Talk => async (_key, call) => {
  calls.push(call);
  return { output, ...tokens };
};

beforeEach(() => {
  calls = [];
  regularsLimiter.reset();
  regularsDeps.talk = answer(REPLY);
});
afterEach(() => {
  regularsDeps.talk = realTalk;
});

describe('the routes exist only with a key and a meter', () => {
  it('404s without the secret or the binding', async () => {
    const { env } = setup();
    expect(regularsEnabled(env)).toBe(true);
    for (const missing of [{ ANTHROPIC_API_KEY: '' }, { SPEND_METER: undefined }] as Partial<Env>[]) {
      const off = { ...env, ...missing } as Env;
      expect(regularsEnabled(off)).toBe(false);
      expect((await worker.fetch(post('/api/regulars/match', MATCH), off)).status).toBe(404);
      expect((await worker.fetch(post('/api/regulars/move', MOVE), off)).status).toBe(404);
    }
    expect(calls).toHaveLength(0);
  });

  it('refuses another origin, another method, a bad body, and a flood', async () => {
    const { env } = setup();
    expect((await worker.fetch(post('/api/regulars/match', MATCH, { origin: 'https://evil.example' }), env)).status).toBe(403);
    expect((await worker.fetch(post('/api/regulars/match', MATCH, { method: 'GET' }), env)).status).toBe(405);
    expect((await worker.fetch(post('/api/regulars/match', '{nope'), env)).status).toBe(400);
    expect((await worker.fetch(post('/api/regulars/match', { ...MATCH, regular: 'Mallory' }), env)).status).toBe(400);
    expect((await worker.fetch(post('/api/regulars/match', { ...MATCH, hands: ['x'.repeat(17_000)] }), env)).status).toBe(413);
    expect(calls).toHaveLength(0);
    regularsLimiter.reset();
    let last = 0;
    for (let i = 0; i <= REGULARS_LIMIT; i++) last = (await worker.fetch(post('/api/regulars/move', MOVE, { ip: '198.51.100.1' }), env)).status;
    expect(last).toBe(429);
  });
});

describe('a finished match', () => {
  it('returns the regular\'s lines and meters what the call cost', async () => {
    const { env, spent } = setup();
    const res = await worker.fetch(post('/api/regulars/match', MATCH), env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(REPLY);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.model).toBe(DEFAULT_REGULARS_MODEL);
    expect(calls[0]!.system).toContain(A);
    expect(calls[0]!.user).toContain('Hand 1.');
    // 900 in and 200 out on Opus 5.6: $0.0036 + $0.0040.
    expect(spent()).toBe(7600);
  });

  it('says nothing (204) when the reply does not read, and still counts the cost', async () => {
    const { env, spent } = setup();
    regularsDeps.talk = answer({ closing: '<b>no</b>' });
    expect((await worker.fetch(post('/api/regulars/match', MATCH), env)).status).toBe(204);
    expect(spent()).toBe(7600);
  });

  it('uses the model the deployment names, and refuses one it cannot price', async () => {
    const { env } = setup({ REGULARS_MODEL: 'claude-haiku-5-5' });
    await worker.fetch(post('/api/regulars/match', MATCH), env);
    expect(calls[0]!.model).toBe('claude-haiku-5-5');
    const odd = setup({ REGULARS_MODEL: 'some-future-model' });
    expect((await worker.fetch(post('/api/regulars/match', MATCH), odd.env)).status).toBe(500);
  });
});

describe('the daily ceiling', () => {
  it('defaults to a dollar and reads the deployment\'s figure', () => {
    expect(dailyCapMicros({})).toBe(1_000_000);
    expect(dailyCapMicros({ REGULARS_DAILY_USD: '0.25' })).toBe(250_000);
    expect(dailyCapMicros({ REGULARS_DAILY_USD: 'lots' })).toBe(0);
  });

  it('refuses a call before it is made once the day could go over, and never passes the ceiling', async () => {
    // Every call costs its whole reservation, from many addresses, against a 20-cent day.
    const { env, spent } = setup({ REGULARS_DAILY_USD: '0.2' });
    regularsDeps.talk = async (_key, call) => {
      calls.push(call);
      return { output: REPLY, inputTokens: 0, outputTokens: call.maxTokens };
    };
    let said = 0;
    let silent = 0;
    for (let i = 0; i < 30; i++) {
      const status = (await worker.fetch(post('/api/regulars/match', MATCH, { ip: `203.0.113.${i}` }), env)).status;
      if (status === 200) said++;
      else if (status === 204) silent++;
    }
    expect(said).toBeGreaterThan(0);
    expect(silent).toBeGreaterThan(0);
    expect(calls).toHaveLength(said);
    expect(spent()).toBeLessThanOrEqual(200_000);
  });

  it('keeps one address to its share of the day', async () => {
    const { env, spent } = setup({ REGULARS_DAILY_USD: '0.2' });
    regularsDeps.talk = async (_key, call) => ({ output: REPLY, inputTokens: 0, outputTokens: call.maxTokens });
    let said = 0;
    for (let i = 0; i < 10; i++) if ((await worker.fetch(post('/api/regulars/match', MATCH), env)).status === 200) said++;
    // It is stopped short of the day's ceiling, at its share.
    expect(said).toBeGreaterThan(0);
    expect(said).toBeLessThan(10);
    expect(spent()).toBeLessThanOrEqual(200_000 * CLIENT_SHARE);
    // Someone else still gets a word in.
    expect((await worker.fetch(post('/api/regulars/match', MATCH, { ip: '198.51.100.7' }), env)).status).toBe(200);
  });

  it('gives a reservation back when nothing was billed, and keeps it when something may have been', async () => {
    const { env, spent } = setup();
    regularsDeps.talk = async () => {
      throw new NothingBilled('api 529');
    };
    expect((await worker.fetch(post('/api/regulars/match', MATCH), env)).status).toBe(204);
    expect(spent()).toBe(0);
    regularsDeps.talk = async () => {
      throw new Error('timed out');
    };
    expect((await worker.fetch(post('/api/regulars/match', MATCH), env)).status).toBe(204);
    expect(spent()).toBeGreaterThan(0);
  });

  it('forgets yesterday', async () => {
    const { env, storage } = setup();
    storage.map.set(`${SPEND_DAY_PREFIX}2020-01-01`, 999_999);
    expect((await worker.fetch(post('/api/regulars/match', MATCH), env)).status).toBe(200);
    expect(storage.map.has(`${SPEND_DAY_PREFIX}2020-01-01`)).toBe(false);
  });
});

describe('the Claude seat', () => {
  it('returns the card Claude chose, on the seat\'s model', async () => {
    const { env } = setup();
    regularsDeps.talk = answer({ card: 'QS' }, { inputTokens: 400, outputTokens: 10 });
    const res = await worker.fetch(post('/api/regulars/move', MOVE), env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ card: 'QS' });
    expect(calls[0]!.model).toBe(DEFAULT_SEAT_MODEL);
    expect(calls[0]!.user).toContain('Legal cards: 10H QS.');
  });

  it('says nothing when the card named is not legal', async () => {
    const { env } = setup();
    regularsDeps.talk = answer({ card: 'AS' });
    expect((await worker.fetch(post('/api/regulars/move', MOVE), env)).status).toBe(204);
  });
});
