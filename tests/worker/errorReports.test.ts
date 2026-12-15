// Error reports on the Worker (src/wire/errorReport.ts): the wire shape's
// validation and the key that makes two reports one break; the store (a
// second FeedbackLog instance: a repeat counts, a new break is a row, the cap
// on distinct breaks); and the routes in front of it: POST /api/errors
// (origin allowlist, rate limit, size cap, validation, nothing about the
// sender kept) and GET / DELETE /admin/errors (absent without ADMIN_TOKEN,
// Bearer check, most recent first).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker, { ERROR_REPORT_LIMIT, errorReportLimiter, type Env } from '../../worker/src/app.js';
import { ERROR_GROUPS_KEY, FeedbackLog } from '../../worker/src/FeedbackLog.js';
import { MAX_ERROR_BODY_BYTES, MAX_ERROR_GROUPS, errorKey, parseErrorReport, type ErrorGroup, type ErrorReport } from '../../src/wire/errorReport.js';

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
    for (const [k, v] of this.map) if (k.startsWith(prefix)) out.set(k, structuredClone(v) as T);
    return out;
  }
  async deleteAll(): Promise<void> {
    this.map.clear();
  }
}

const UI = 'https://trystero.pages.dev';
const TOKEN = 's3cret-token';

function setup(vars: { readonly ADMIN_TOKEN?: string | undefined } = {}, bound = true) {
  // One store per instance name, as the namespace gives: feedback and errors do not share storage.
  const stores = new Map<string, { storage: FakeStorage; log: FeedbackLog }>();
  const at = (name: string) => {
    let s = stores.get(name);
    if (!s) {
      const storage = new FakeStorage();
      stores.set(name, (s = { storage, log: new FeedbackLog({ storage } as unknown as DurableObjectState) }));
    }
    return s;
  };
  const ns = {
    idFromName: (name: string) => ({ name }),
    get: (id: { name: string }) => ({ fetch: (req: Request) => at(id.name).log.fetch(req) }),
  };
  const env = {
    MATCH_ROOM: {} as Env['MATCH_ROOM'],
    ...(bound ? { FEEDBACK_LOG: ns as unknown as DurableObjectNamespace } : {}),
    ALLOWED_ORIGINS: UI,
    ADMIN_TOKEN: TOKEN,
    ...vars,
  } as Env;
  return { env, stores, at };
}

const report = (over: Record<string, unknown> = {}) => ({
  kind: 'error',
  message: "TypeError: Cannot read properties of undefined (reading 'suit')",
  stack: 'TypeError: Cannot read properties of undefined\n    at f (/assets/index-abc.js:1:2345)',
  build: '4.6.0 (abc1234)',
  where: 'local',
  game: 'hearts',
  ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X)',
  screen: '390x664',
  ...over,
});

function post(body: unknown, { origin = UI as string | null, ip = '203.0.113.7' } = {}): Request {
  const headers = new Headers({ 'Content-Type': 'application/json', 'CF-Connecting-IP': ip });
  if (origin !== null) headers.set('Origin', origin);
  return new Request('https://w.example/api/errors', { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });
}

function admin({ method = 'GET', token = TOKEN as string | null } = {}): Request {
  const headers = new Headers({ Origin: UI });
  if (token !== null) headers.set('Authorization', `Bearer ${token}`);
  return new Request('https://w.example/admin/errors', { method, headers });
}

const read = async (env: Env) => (await (await worker.fetch(admin(), env)).json()) as { total: number; groups: ErrorGroup[] };

let logged: unknown[][] = [];
beforeEach(() => {
  errorReportLimiter.reset();
  logged = [];
  vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => void logged.push(args));
});
afterEach(() => vi.restoreAllMocks());

describe('the report on the wire', () => {
  it('keeps the fields it knows, drops the rest, and has no field for a person', () => {
    const parsed = parseErrorReport({ ...report(), tester: 't-abcdef12', name: 'Jeff', url: 'https://x.example/room/1', playerId: 'p-1' });
    expect(parsed.ok && Object.keys(parsed.value).sort()).toEqual(['build', 'game', 'kind', 'message', 'screen', 'stack', 'ua', 'where']);
  });

  it('refuses a report without what it must have, and drops a bad optional field', () => {
    expect(parseErrorReport(null).ok).toBe(false);
    expect(parseErrorReport(report({ kind: 'warning' })).ok).toBe(false);
    expect(parseErrorReport(report({ message: '' })).ok).toBe(false);
    expect(parseErrorReport(report({ message: 'x'.repeat(301) })).ok).toBe(false);
    expect(parseErrorReport(report({ build: undefined })).ok).toBe(false);
    expect(parseErrorReport(report({ where: 'kitchen' })).ok).toBe(false);
    const loose = parseErrorReport(report({ game: 'not a game!', screen: 'wide', stack: 5, ua: 'x'.repeat(201) }));
    expect(loose.ok && Object.keys(loose.value).sort()).toEqual(['build', 'kind', 'message', 'where']);
  });

  it('two reports are one break when kind, message (numbers aside), first frame and build agree', () => {
    const a = report() as ErrorReport;
    expect(errorKey(a)).toMatch(/^[0-9a-f]{8}$/);
    expect(errorKey({ ...a, ua: 'another browser', screen: '1280x800', game: 'spades', where: 'remote' })).toBe(errorKey(a));
    expect(errorKey({ ...a, message: 'seat 2 has no card' })).toBe(errorKey({ ...a, message: 'seat 3 has no card' }));
    expect(errorKey({ ...a, build: '4.6.1 (def5678)' })).not.toBe(errorKey(a));
    expect(errorKey({ ...a, kind: 'render' })).not.toBe(errorKey(a));
    expect(errorKey({ ...a, stack: 'TypeError\n    at g (/assets/other.js:1:1)' })).not.toBe(errorKey(a));
  });
});

describe('POST /api/errors', () => {
  it('counts a repeat on its break, keeps the latest report of it, and stores nothing about the sender', async () => {
    const { env, at, stores } = setup();
    const res = await worker.fetch(post(report()), env);
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(UI);
    await worker.fetch(post(report({ screen: '1280x800' }), { ip: '198.51.100.9' }), env);
    await worker.fetch(post(report({ message: 'RangeError: other' })), env);
    const { total, groups } = await read(env);
    expect(total).toBe(3);
    expect(groups.map((g) => g.count).sort()).toEqual([1, 2]);
    expect(groups.find((g) => g.count === 2)?.report.screen).toBe('1280x800');
    // Its own instance: the feedback store is untouched.
    expect([...stores.keys()]).toEqual(['errors']);
    const kept = JSON.stringify([...at('errors').storage.map.entries()]) + JSON.stringify(logged);
    expect(kept).not.toContain('203.0.113.7');
    expect(kept).not.toContain('198.51.100.9');
  });

  it('refuses a foreign or missing origin, bad JSON, an invalid body and an oversized one', async () => {
    const { env } = setup();
    expect((await worker.fetch(post(report(), { origin: 'https://evil.example' }), env)).status).toBe(403);
    expect((await worker.fetch(post(report(), { origin: null }), env)).status).toBe(403);
    expect((await worker.fetch(post('{nope'), env)).status).toBe(400);
    expect((await worker.fetch(post(report({ kind: 'warning' })), env)).status).toBe(400);
    expect((await worker.fetch(post(JSON.stringify(report({ pad: 'x'.repeat(MAX_ERROR_BODY_BYTES) }))), env)).status).toBe(413);
    expect((await read(env)).total).toBe(0);
  });

  it('rate-limits one address, only accepts POST, and is absent when the store is not bound', async () => {
    const { env } = setup();
    for (let i = 0; i < ERROR_REPORT_LIMIT; i++) expect((await worker.fetch(post(report()), env)).status).toBe(204);
    expect((await worker.fetch(post(report()), env)).status).toBe(429);
    expect((await worker.fetch(post(report(), { ip: '198.51.100.1' }), env)).status).toBe(204);
    expect((await worker.fetch(new Request('https://w.example/api/errors', { headers: { Origin: UI } }), env)).status).toBe(405);
    expect((await worker.fetch(post(report(), { ip: '198.51.100.2' }), setup({}, false).env)).status).toBe(404);
  });

  it('a store full of distinct breaks refuses a new one and still counts an old one', async () => {
    const { env, at } = setup();
    await worker.fetch(post(report()), env);
    at('errors').storage.map.set(ERROR_GROUPS_KEY, MAX_ERROR_GROUPS);
    expect((await worker.fetch(post(report({ message: 'Error: brand new' })), env)).status).toBe(507);
    expect((await worker.fetch(post(report()), env)).status).toBe(204);
    expect((await read(env)).total).toBe(2);
  });
});

describe('/admin/errors', () => {
  it('does not exist without ADMIN_TOKEN, and needs the Bearer token', async () => {
    expect((await worker.fetch(admin(), setup({ ADMIN_TOKEN: undefined }).env)).status).toBe(404);
    const { env } = setup();
    expect((await worker.fetch(admin({ token: null }), env)).status).toBe(401);
    expect((await worker.fetch(admin({ token: 'wrong' }), env)).status).toBe(401);
    expect((await worker.fetch(admin({ method: 'POST' }), env)).status).toBe(405);
  });

  it('lists the breaks most recent first, and DELETE clears them', async () => {
    const { env } = setup();
    vi.useFakeTimers();
    try {
      vi.setSystemTime(1_000);
      await worker.fetch(post(report({ message: 'Error: first' })), env);
      vi.setSystemTime(2_000);
      await worker.fetch(post(report({ message: 'Error: second' })), env);
      vi.setSystemTime(3_000);
      await worker.fetch(post(report({ message: 'Error: first' })), env);
    } finally {
      vi.useRealTimers();
    }
    const { groups } = await read(env);
    expect(groups.map((g) => [g.report.message, g.count, g.first, g.last])).toEqual([
      ['Error: first', 2, 1_000, 3_000],
      ['Error: second', 1, 2_000, 2_000],
    ]);
    expect((await worker.fetch(admin({ method: 'DELETE' }), env)).status).toBe(204);
    expect((await read(env)).groups).toEqual([]);
  });
});
