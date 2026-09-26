// The Worker's `fetch` handler (worker/src/index.ts) with a fake env: origin
// policy (D2), issued rooms and the upgrade rate limit (D3), /healthz and the
// admin purge route (D6). The Durable Object namespace is a recording stub —
// MatchRoom itself is covered by matchRoom.test.ts.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker, {
  CREATE_MATCH_LIMIT,
  UPGRADE_LIMIT,
  createMatchLimiter,
  isOriginAllowed,
  upgradeLimiter,
  type Env,
} from '../../worker/src/index.js';

interface Recorded {
  readonly name: string;
  readonly url: string;
  readonly method: string;
}

function fakeEnv(vars: Partial<Omit<Env, 'MATCH_ROOM'>> = {}, doStatus = 204) {
  const calls: Recorded[] = [];
  const ns = {
    idFromName: (name: string) => ({ name }),
    get: (id: { name: string }) => ({
      fetch: async (req: Request) => {
        calls.push({ name: id.name, url: req.url, method: req.method });
        return new Response(null, { status: doStatus });
      },
    }),
  };
  const env = { MATCH_ROOM: ns as unknown as Env['MATCH_ROOM'], ...vars } as Env;
  return { env, calls };
}

const UI = 'https://trystero.pages.dev';

function upgrade(origin: string | null, ip = '203.0.113.9', path = '/match/whist/abc123/ws?playerId=p1'): Request {
  const headers = new Headers({ Upgrade: 'websocket', 'CF-Connecting-IP': ip });
  if (origin !== null) headers.set('Origin', origin);
  return new Request(`https://w.example${path}`, { headers });
}

beforeEach(() => {
  createMatchLimiter.reset();
  upgradeLimiter.reset();
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('origins (D2): fail closed without an allowlist', () => {
  it('unset ALLOWED_ORIGINS refuses every upgrade and grants no CORS', async () => {
    const { env, calls } = fakeEnv();
    expect((await worker.fetch(upgrade(UI), env)).status).toBe(403);
    expect((await worker.fetch(upgrade(null), env)).status).toBe(403);
    expect(calls).toHaveLength(0);
    const pre = await worker.fetch(new Request('https://w.example/api/lobby/create-match', { method: 'OPTIONS', headers: { Origin: UI } }), env);
    expect(pre.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('an allowlist admits its origins only, and echoes them in CORS', async () => {
    const { env, calls } = fakeEnv({ ALLOWED_ORIGINS: `${UI}, https://staging.trystero.pages.dev` });
    expect((await worker.fetch(upgrade(UI), env)).status).toBe(204);
    expect(calls[0]!.name).toBe('whist:abc123');
    expect((await worker.fetch(upgrade('https://evil.example'), env)).status).toBe(403);
    expect((await worker.fetch(upgrade(null), env)).status).toBe(403);
    const ok = await worker.fetch(new Request('https://w.example/healthz', { headers: { Origin: UI } }), env);
    expect(ok.headers.get('Access-Control-Allow-Origin')).toBe(UI);
    expect(ok.headers.get('Vary')).toBe('Origin');
    const foreign = await worker.fetch(new Request('https://w.example/healthz', { headers: { Origin: 'https://evil.example' } }), env);
    expect(foreign.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('DEV_MODE=1 opens everything (wrangler dev); an explicit list still wins', async () => {
    expect(isOriginAllowed('http://localhost:5173', { DEV_MODE: '1' } as Env)).toBe(true);
    expect(isOriginAllowed(null, { DEV_MODE: '1' } as Env)).toBe(true);
    expect(isOriginAllowed('http://localhost:5173', { DEV_MODE: '1', ALLOWED_ORIGINS: UI } as Env)).toBe(false);
    expect(isOriginAllowed('http://localhost:5173', { DEV_MODE: '0' } as Env)).toBe(false);
    const { env } = fakeEnv({ DEV_MODE: '1' });
    const res = await worker.fetch(new Request('https://w.example/healthz'), env);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });
});

describe('create-match issues the room (D3)', () => {
  it('asks the room\'s Durable Object to issue it before returning the URL', async () => {
    const { env, calls } = fakeEnv({ ALLOWED_ORIGINS: UI });
    const res = await worker.fetch(new Request('https://w.example/api/lobby/create-match?game=hearts&bots=2', { headers: { Origin: UI } }), env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { matchId: string; url: string; bots: number };
    expect(body.url).toBe(`wss://w.example/match/hearts/${body.matchId}/ws?bots=2`);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.method).toBe('POST');
    expect(calls[0]!.name).toBe(`hearts:${body.matchId}`);
    expect(calls[0]!.url).toBe(`https://do/issue?gameId=hearts&matchId=${body.matchId}&bots=2`);
  });

  it('a failed issue is a 500, not a URL to a room that does not exist', async () => {
    const { env } = fakeEnv({ ALLOWED_ORIGINS: UI }, 500);
    const res = await worker.fetch(new Request('https://w.example/api/lobby/create-match?game=whist'), env);
    expect(res.status).toBe(500);
  });

  it('rate-limits create-match per IP', async () => {
    const { env } = fakeEnv({ ALLOWED_ORIGINS: UI });
    const req = () => new Request('https://w.example/api/lobby/create-match?game=whist', { headers: { 'CF-Connecting-IP': '198.51.100.1' } });
    for (let i = 0; i < CREATE_MATCH_LIMIT; i++) expect((await worker.fetch(req(), env)).status).toBe(200);
    const limited = await worker.fetch(req(), env);
    expect(limited.status).toBe(429);
    expect(limited.headers.get('Retry-After')).toBe('60');
  });
});

describe('the upgrade route', () => {
  it('rate-limits upgrades per IP, other IPs unaffected', async () => {
    const { env } = fakeEnv({ ALLOWED_ORIGINS: UI });
    for (let i = 0; i < UPGRADE_LIMIT; i++) expect((await worker.fetch(upgrade(UI, '192.0.2.7'), env)).status).toBe(204);
    expect((await worker.fetch(upgrade(UI, '192.0.2.7'), env)).status).toBe(429);
    expect((await worker.fetch(upgrade(UI, '192.0.2.8'), env)).status).toBe(204);
  });

  it('logs one structured line per attempt, with a player tag and never the id', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const { env } = fakeEnv({ ALLOWED_ORIGINS: UI });
    await worker.fetch(upgrade('https://evil.example', '192.0.2.9', '/match/whist/abc123/ws?playerId=secret-id'), env);
    const line = JSON.parse(String(log.mock.calls.at(-1)![0])) as Record<string, unknown>;
    expect(line).toMatchObject({ evt: 'upgrade', room: 'whist:abc123', origin: 'https://evil.example', status: 403 });
    expect(line['player']).toMatch(/^[0-9a-f]{8}$/);
    expect(JSON.stringify(line)).not.toContain('secret-id');
  });

  it('forwards role=spectator to the room (its spectator allowance, D5)', async () => {
    const { env, calls } = fakeEnv({ ALLOWED_ORIGINS: UI });
    await worker.fetch(upgrade(UI, '1.2.3.4', '/match/whist/abc123/ws?playerId=w&role=spectator'), env);
    await worker.fetch(upgrade(UI, '1.2.3.4', '/match/whist/abc123/ws?playerId=p&role=admin'), env);
    expect(calls[0]!.url).toContain('&role=spectator');
    expect(calls[1]!.url).not.toContain('role=');
  });

  it('keeps its 400 / 404 / 426 answers', async () => {
    const { env } = fakeEnv({ ALLOWED_ORIGINS: UI });
    expect((await worker.fetch(upgrade(UI, '1.1.1.1', '/match/euchre/abc/ws?playerId=p'), env)).status).toBe(404);
    expect((await worker.fetch(upgrade(UI, '1.1.1.1', '/match/whist/abc/ws'), env)).status).toBe(400);
    const noUpgrade = new Request('https://w.example/match/whist/abc/ws?playerId=p', { headers: { Origin: UI } });
    expect((await worker.fetch(noUpgrade, env)).status).toBe(426);
  });
});

describe('/healthz and /admin/purge (D6)', () => {
  it('/healthz reports the build', async () => {
    const { env } = fakeEnv({ APP_VERSION: '3.0.0-beta.1', GIT_SHA: 'abc1234' });
    const body = (await (await worker.fetch(new Request('https://w.example/healthz'), env)).json()) as Record<string, unknown>;
    expect(body).toMatchObject({ ok: true, version: '3.0.0-beta.1', sha: 'abc1234' });
    const dev = (await (await worker.fetch(new Request('https://w.example/healthz'), fakeEnv().env)).json()) as Record<string, unknown>;
    expect(dev).toMatchObject({ version: 'dev', sha: 'unknown' });
  });

  it('purge exists only with ADMIN_TOKEN and needs it', async () => {
    const post = (auth?: string) =>
      new Request('https://w.example/admin/purge?game=whist&match=abc123', {
        method: 'POST',
        headers: auth ? { Authorization: auth } : {},
      });
    expect((await worker.fetch(post('Bearer x'), fakeEnv().env)).status).toBe(404);
    const { env, calls } = fakeEnv({ ADMIN_TOKEN: 's3cret' });
    expect((await worker.fetch(post(), env)).status).toBe(401);
    expect((await worker.fetch(post('Bearer nope!'), env)).status).toBe(401);
    expect(calls).toHaveLength(0);
    expect((await worker.fetch(post('Bearer s3cret'), env)).status).toBe(204);
    expect(calls[0]).toEqual({ name: 'whist:abc123', url: 'https://do/purge', method: 'POST' });
    const bad = new Request('https://w.example/admin/purge?game=euchre&match=x', { method: 'POST', headers: { Authorization: 'Bearer s3cret' } });
    expect((await worker.fetch(bad, env)).status).toBe(400);
  });
});
