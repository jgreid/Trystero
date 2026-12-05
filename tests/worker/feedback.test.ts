// Playtest feedback on the Worker: the FeedbackLog Durable Object (store,
// update by id keeping the first time, the entry cap, list, clear) and the
// fetch routes in front of it — POST /api/feedback (origin allowlist, rate
// limit, size cap, validation, unknown game) and GET / DELETE /admin/feedback
// (absent without ADMIN_TOKEN, Bearer check, JSON summary, CSV, game filter).
// The namespace stub routes to one real FeedbackLog over fake storage.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker, { FEEDBACK_LIMIT, feedbackLimiter, type Env } from '../../worker/src/index.js';
import {
  FEEDBACK_COUNT_KEY,
  FeedbackLog,
  MAX_FEEDBACK_ENTRIES,
} from '../../worker/src/FeedbackLog.js';
import { MAX_FEEDBACK_BODY_BYTES, type FeedbackEntry, type FeedbackSummary } from '../../src/wire/feedback.js';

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
  async list<T>({ prefix }: { prefix: string }): Promise<Map<string, T>> {
    const out = new Map<string, T>();
    for (const [k, v] of [...this.map].sort(([a], [b]) => a.localeCompare(b))) {
      if (k.startsWith(prefix)) out.set(k, structuredClone(v) as T);
    }
    return out;
  }
  async deleteAll(): Promise<void> {
    this.map.clear();
  }
}

const UI = 'https://trystero.pages.dev';
const TOKEN = 's3cret-token';

function setup(vars: { readonly [K in 'ALLOWED_ORIGINS' | 'ADMIN_TOKEN']?: string | undefined } = {}, bound = true) {
  const storage = new FakeStorage();
  const log = new FeedbackLog({ storage } as unknown as DurableObjectState);
  const names: string[] = [];
  const ns = {
    idFromName: (name: string) => ({ name }),
    get: (id: { name: string }) => ({
      fetch: (req: Request) => {
        names.push(id.name);
        return log.fetch(req);
      },
    }),
  };
  const env = {
    MATCH_ROOM: {} as Env['MATCH_ROOM'],
    ...(bound ? { FEEDBACK_LOG: ns as unknown as DurableObjectNamespace } : {}),
    ALLOWED_ORIGINS: UI,
    ADMIN_TOKEN: TOKEN,
    ...vars,
  } as Env;
  return { env, storage, names };
}

const vote = (over: Record<string, unknown> = {}) => ({
  id: 'f-0123456789abcdef',
  kind: 'hand',
  verdict: 'up',
  game: 'hearts',
  mode: 'local',
  seats: ['human', 'tactician', 'tactician', 'tactician'],
  tester: 't-abcdef12',
  ...over,
});

function post(body: unknown, { origin = UI as string | null, ip = '203.0.113.7' } = {}): Request {
  const headers = new Headers({ 'Content-Type': 'application/json', 'CF-Connecting-IP': ip });
  if (origin !== null) headers.set('Origin', origin);
  return new Request('https://w.example/api/feedback', {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

function admin(query = '', { method = 'GET', token = TOKEN as string | null } = {}): Request {
  const headers = new Headers({ Origin: UI });
  if (token !== null) headers.set('Authorization', `Bearer ${token}`);
  return new Request(`https://w.example/admin/feedback${query}`, { method, headers });
}

beforeEach(() => {
  feedbackLimiter.reset();
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('POST /api/feedback', () => {
  it('stores a vote in the one FeedbackLog, with CORS for the UI', async () => {
    const { env, storage, names } = setup();
    const res = await worker.fetch(post(vote()), env);
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(UI);
    expect(names).toEqual(['feedback']);
    const saved = storage.map.get('e:f-0123456789abcdef') as FeedbackEntry;
    expect(saved).toMatchObject({ verdict: 'up', game: 'hearts', tester: 't-abcdef12' });
    expect(typeof saved.ts).toBe('number');
    expect(storage.map.get(FEEDBACK_COUNT_KEY)).toBe(1);
  });

  it('a second send with the same id (the note) updates the entry and keeps its time', async () => {
    const { env, storage } = setup();
    vi.spyOn(Date, 'now').mockReturnValue(1_000);
    await worker.fetch(post(vote()), env);
    vi.spyOn(Date, 'now').mockReturnValue(9_000);
    expect((await worker.fetch(post(vote({ verdict: 'down', comment: 'the bots dawdled' })), env)).status).toBe(204);
    const saved = storage.map.get('e:f-0123456789abcdef') as FeedbackEntry;
    expect(saved).toMatchObject({ verdict: 'down', comment: 'the bots dawdled', ts: 1_000, updated: 9_000 });
    expect(storage.map.get(FEEDBACK_COUNT_KEY)).toBe(1);
  });

  it('refuses a foreign or missing origin', async () => {
    const { env, storage } = setup();
    expect((await worker.fetch(post(vote(), { origin: 'https://evil.example' }), env)).status).toBe(403);
    expect((await worker.fetch(post(vote(), { origin: null }), env)).status).toBe(403);
    expect(storage.map.size).toBe(0);
  });

  it('refuses bad JSON, an invalid body, an unknown game and an oversized body', async () => {
    const { env, storage } = setup();
    expect((await worker.fetch(post('{not json'), env)).status).toBe(400);
    expect((await worker.fetch(post(vote({ verdict: 'meh' })), env)).status).toBe(400);
    expect((await worker.fetch(post(vote({ game: 'chess' })), env)).status).toBe(400);
    expect((await worker.fetch(post(vote({ pad: 'x'.repeat(MAX_FEEDBACK_BODY_BYTES) })), env)).status).toBe(413);
    expect(storage.map.size).toBe(0);
  });

  it('rate-limits one IP', async () => {
    const { env } = setup();
    for (let i = 0; i < FEEDBACK_LIMIT; i++) {
      expect((await worker.fetch(post(vote({ id: `f-rate-${String(i).padStart(4, '0')}` })), env)).status).toBe(204);
    }
    expect((await worker.fetch(post(vote({ id: 'f-rate-over' })), env)).status).toBe(429);
    expect((await worker.fetch(post(vote({ id: 'f-rate-other' }), { ip: '198.51.100.1' }), env)).status).toBe(204);
  });

  it('only accepts POST, and is absent when the store is not bound', async () => {
    const { env } = setup();
    expect((await worker.fetch(new Request('https://w.example/api/feedback', { headers: { Origin: UI } }), env)).status).toBe(405);
    expect((await worker.fetch(post(vote()), setup({}, false).env)).status).toBe(404);
  });

  it('a full store refuses new entries but still takes a note on an old one', async () => {
    const { env, storage } = setup();
    await worker.fetch(post(vote()), env);
    storage.map.set(FEEDBACK_COUNT_KEY, MAX_FEEDBACK_ENTRIES);
    expect((await worker.fetch(post(vote({ id: 'f-brand-new-1' })), env)).status).toBe(507);
    expect((await worker.fetch(post(vote({ comment: 'late note' })), env)).status).toBe(204);
  });
});

describe('/admin/feedback', () => {
  async function seed(env: Env) {
    await worker.fetch(post(vote()), env);
    await worker.fetch(post(vote({ id: 'f-second-vote', verdict: 'down', comment: 'meh, slow', tester: 't-zzzzzzzz' })), env);
    await worker.fetch(post(vote({ id: 'f-spades-vote', game: 'spades', mode: 'remote', seats: undefined, options: { bots: 2 } })), env);
  }

  it('does not exist without ADMIN_TOKEN', async () => {
    const { env } = setup({ ADMIN_TOKEN: undefined });
    expect((await worker.fetch(admin(), env)).status).toBe(404);
  });

  it('needs the Bearer token', async () => {
    const { env } = setup();
    expect((await worker.fetch(admin('', { token: null }), env)).status).toBe(401);
    expect((await worker.fetch(admin('', { token: 'wrong' }), env)).status).toBe(401);
  });

  it('returns the summary and every entry, CORS-readable by the UI', async () => {
    const { env } = setup();
    await seed(env);
    const res = await worker.fetch(admin(), env);
    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(UI);
    const body = (await res.json()) as { summary: FeedbackSummary; entries: FeedbackEntry[] };
    expect(body.entries).toHaveLength(3);
    expect(body.summary.total).toMatchObject({ up: 2, down: 1, comments: 1, testers: 2 });
    expect(body.summary.byGame[0]).toMatchObject({ game: 'hearts', up: 1, down: 1 });
    expect(body.summary.byTable.map((r) => r.table)).toContain('remote, 2 bots');
  });

  it('filters by game and exports CSV', async () => {
    const { env } = setup();
    await seed(env);
    const res = await worker.fetch(admin('?format=csv&game=hearts'), env);
    expect(res.headers.get('Content-Type')).toContain('text/csv');
    const lines = (await res.text()).trim().split('\n');
    expect(lines).toHaveLength(3);
    expect(lines.slice(1).every((l) => l.includes(',hearts,'))).toBe(true);
  });

  it('DELETE clears the store', async () => {
    const { env, storage } = setup();
    await seed(env);
    expect((await worker.fetch(admin('', { method: 'DELETE' }), env)).status).toBe(204);
    expect(storage.map.size).toBe(0);
    const body = (await (await worker.fetch(admin(), env)).json()) as { entries: unknown[] };
    expect(body.entries).toHaveLength(0);
  });

  it('the preflight allows the Authorization header and the methods', async () => {
    const { env } = setup();
    const pre = await worker.fetch(new Request('https://w.example/admin/feedback', { method: 'OPTIONS', headers: { Origin: UI } }), env);
    expect(pre.headers.get('Access-Control-Allow-Headers')).toContain('Authorization');
    expect(pre.headers.get('Access-Control-Allow-Methods')).toContain('POST');
    expect(pre.headers.get('Access-Control-Allow-Methods')).toContain('DELETE');
  });
});
