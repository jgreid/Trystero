// The shell reader for playtest feedback (bin/feedback.ts): where the Worker
// address and the token may come from (the token never from a flag, never
// over plain http to another machine), what it asks the Worker, and how a
// refusal is put into words. The digest itself is tests/wire/feedback.test.ts.
import { describe, expect, it } from 'vitest';
import { explainStatus, parseArgs, readFeedback, type FeedbackArgs } from '../bin/feedback.js';

const env = { TRYSTERO_ADMIN_TOKEN: ' s3cret ', TRYSTERO_WORKER_URL: 'https://w.example.workers.dev/' };
const ok = (r: ReturnType<typeof parseArgs>): FeedbackArgs => {
  if (!r.ok) throw new Error(r.error);
  return r.args;
};

describe('parseArgs', () => {
  it('reads the address and token from the environment', () => {
    expect(ok(parseArgs([], env))).toEqual({ host: 'https://w.example.workers.dev', token: 's3cret', json: false });
  });

  it('lets --host win, adds https to a bare name, and reads the filters', () => {
    const args = ok(parseArgs(['--host=other.example/path', '--game=hearts', '--since=2026-12-10', '--out=f.md', '--json'], env));
    expect(args).toEqual({ host: 'https://other.example', token: 's3cret', game: 'hearts', since: Date.UTC(2026, 11, 10), out: 'f.md', json: true });
  });

  it('falls back to ADMIN_TOKEN', () => {
    expect(ok(parseArgs(['--host=https://w.example'], { ADMIN_TOKEN: 'x' })).token).toBe('x');
  });

  it('refuses a token on the command line, a missing token and a missing address', () => {
    expect(parseArgs(['--token=abc'], env)).toEqual({ ok: false, error: 'the token goes in TRYSTERO_ADMIN_TOKEN, not in a flag' });
    expect(parseArgs(['--host=https://w.example'], {}).ok).toBe(false);
    expect(parseArgs([], { TRYSTERO_ADMIN_TOKEN: 'x' }).ok).toBe(false);
    expect(parseArgs(['--since=tuesday'], env).ok).toBe(false);
    expect(parseArgs(['hearts'], env).ok).toBe(false);
  });

  it('sends the token over https only, except to this machine', () => {
    expect(parseArgs(['--host=http://w.example'], env).ok).toBe(false);
    expect(ok(parseArgs(['--host=http://127.0.0.1:8787'], env)).host).toBe('http://127.0.0.1:8787');
    expect(ok(parseArgs(['--host=http://localhost:8787'], env)).host).toBe('http://localhost:8787');
  });
});

describe('readFeedback', () => {
  const args: FeedbackArgs = { host: 'https://w.example', token: 's3cret', json: false };
  const entries = [{ id: 'f-0123456789', kind: 'hand', verdict: 'down', game: 'hearts', mode: 'local', comment: 'too slow', ts: Date.UTC(2026, 11, 12) }];
  const answering = (status: number, body: unknown) => {
    const calls: { url: string; headers: Record<string, string> }[] = [];
    const fetcher = (url: string, init: { headers: Record<string, string> }) => {
      calls.push({ url, headers: init.headers });
      return Promise.resolve({ ok: status === 200, status, json: () => Promise.resolve(body) });
    };
    return { calls, fetcher };
  };

  it('asks the admin route with the token as a Bearer header and renders the digest', async () => {
    const { calls, fetcher } = answering(200, { summary: {}, entries });
    const text = await readFeedback(args, fetcher);
    expect(calls).toEqual([{ url: 'https://w.example/admin/feedback', headers: { Authorization: 'Bearer s3cret' } }]);
    expect(text).toContain('1 vote from 1 tester');
    expect(text).toContain('"too slow"');
    expect(text).not.toContain('s3cret');
  });

  it('applies the filters, and --json passes the answer through', async () => {
    expect(await readFeedback({ ...args, game: 'spades' }, answering(200, { entries }).fetcher)).toContain('No feedback yet.');
    expect(JSON.parse(await readFeedback({ ...args, json: true }, answering(200, { entries }).fetcher))).toEqual({ entries });
  });

  it('puts a refusal into words', async () => {
    await expect(readFeedback(args, answering(401, null).fetcher)).rejects.toThrow(/refused the token/);
    await expect(readFeedback(args, answering(404, null).fetcher)).rejects.toThrow(/ADMIN_TOKEN is not set/);
    await expect(readFeedback(args, answering(200, { hello: 1 }).fetcher)).rejects.toThrow(/not a feedback list/);
    expect(explainStatus(503)).toBe('the Worker answered 503');
  });
});
