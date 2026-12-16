// Error reports, the browser side (src/ui/data/errorReports.ts): what a
// report is built from and what is taken out of it (this site's address,
// query strings), which breaks are never sent (not ours, not readable,
// chatter, a chunk that would not load), the page's limits (five reports,
// never the same break twice), the off switch and a build with nowhere to
// send; and that the saved setting survives a reload only as "off".

import { describe, expect, it, vi } from 'vitest';
import { MAX_PER_PAGE, buildReport, cleanStack, createReporter, errorsEndpoint, scrub, type ReportContext } from '../../src/ui/data/errorReports.js';
import { parseErrorReport } from '../../src/wire/errorReport.js';
import { DEFAULT_SETTINGS, sanitizeSettings } from '../../src/ui/data/persistence.js';

const ctx: ReportContext = {
  where: 'local',
  game: 'hearts',
  origin: 'https://trystero.example',
  ua: 'Mozilla/5.0 (iPhone)',
  screen: '390x664',
  build: '4.6.0 (abc1234)',
};

function thrown(message: string, stack?: string): Error {
  const e = new TypeError(message);
  e.stack = stack ?? `TypeError: ${message}\n    at play (https://trystero.example/assets/index-abc.js?v=3:1:2345)\n    at https://trystero.example/assets/vendor-react-x.js:2:99`;
  return e;
}

describe('building a report', () => {
  it('carries what broke and where, with the site address and query strings taken out, in the shape the Worker accepts', () => {
    const report = buildReport('error', thrown('no card at https://trystero.example/?room=secret'), ctx);
    expect(report).toEqual({
      kind: 'error',
      message: 'TypeError: no card at /',
      stack: 'TypeError: no card at /\nat play (/assets/index-abc.js:1:2345)\nat /assets/vendor-react-x.js:2:99',
      build: '4.6.0 (abc1234)',
      where: 'local',
      game: 'hearts',
      ua: 'Mozilla/5.0 (iPhone)',
      screen: '390x664',
    });
    expect(parseErrorReport(report)).toEqual({ ok: true, value: report });
  });

  it('never carries a room address or a player id, wherever in the text they sit', () => {
    const site = 'https://trystero.example';
    expect(scrub("WebSocket connection to 'wss://worker.example/match/hearts/abc123/ws?playerId=p-0123abcd-4567-89ab-cdef-0123456789ab' failed", site)).toBe(
      "WebSocket connection to 'wss://worker.example' failed",
    );
    expect(scrub('seat lost for p-0123abcd-4567-89ab-cdef-0123456789ab', site)).toBe('seat lost for p-(id)');
    expect(scrub('at https://trystero.example/#join?ws=wss%3A%2F%2Fworker.example%2Fmatch%2Fhearts%2Fabc', site)).toBe('at /');
    expect(scrub('at f (https://trystero.example/assets/index-abc.js:1:2345)', site)).toBe('at f (/assets/index-abc.js:1:2345)');
    expect(scrub('at g (http://127.0.0.1:8788/x/y.js:3:4)', site)).toBe('at g (http://127.0.0.1:8788)');
  });

  it('keeps the top ten frames and takes a string as it is', () => {
    const long = Array.from({ length: 30 }, (_, i) => `    at f${i} (https://trystero.example/assets/a.js:1:${i})`).join('\n');
    expect(cleanStack(long, 'https://trystero.example').split('\n')).toHaveLength(10);
    expect(buildReport('rejection', 'the lobby said no', ctx)).toMatchObject({ kind: 'rejection', message: 'the lobby said no' });
  });

  it('sends nothing for what is not ours, not readable, or not a break', () => {
    expect(buildReport('error', 'Script error.', ctx)).toBeNull();
    expect(buildReport('error', thrown('ResizeObserver loop completed with undelivered notifications.'), ctx)).toBeNull();
    expect(buildReport('error', thrown('x', 'TypeError: x\n    at chrome-extension://abcdef/content.js:1:1'), ctx)).toBeNull();
    expect(buildReport('rejection', thrown('Failed to fetch dynamically imported module: /assets/Settings-x.js'), ctx)).toBeNull();
    const aborted = new Error('The operation was aborted.');
    aborted.name = 'AbortError';
    expect(buildReport('rejection', aborted, ctx)).toBeNull();
    expect(buildReport('rejection', undefined, ctx)).toBeNull();
    expect(buildReport('rejection', { some: 'object' }, ctx)).toBeNull();
  });
});

describe('the page reporter', () => {
  const env = (over: Partial<Parameters<typeof createReporter>[0]> = {}) => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 204 }));
    const report = createReporter({ endpoint: () => 'https://w.example/api/errors', enabled: () => true, context: () => ctx, fetchImpl: fetchImpl as unknown as typeof fetch, ...over });
    return { report, fetchImpl };
  };

  it('posts a break once, however often it happens', async () => {
    const { report, fetchImpl } = env();
    expect(await report('error', thrown('no card'))).toBe(true);
    expect(await report('error', thrown('no card'))).toBe(false);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, { method: string; body: string }];
    expect(url).toBe('https://w.example/api/errors');
    expect(init.method).toBe('POST');
    expect(parseErrorReport(JSON.parse(init.body)).ok).toBe(true);
  });

  it('stops at five reports a page', async () => {
    const { report, fetchImpl } = env();
    for (let i = 0; i < MAX_PER_PAGE + 3; i++) await report('error', thrown(`break ${String.fromCharCode(97 + i)}`));
    expect(fetchImpl).toHaveBeenCalledTimes(MAX_PER_PAGE);
  });

  it('sends nothing when the player turned it off, when there is nowhere to send, and never throws', async () => {
    const off = env({ enabled: () => false });
    expect(await off.report('error', thrown('x'))).toBe(false);
    expect(off.fetchImpl).not.toHaveBeenCalled();
    const nowhere = env({ endpoint: () => null });
    expect(await nowhere.report('error', thrown('x'))).toBe(false);
    expect(nowhere.fetchImpl).not.toHaveBeenCalled();
    const down = env({ fetchImpl: (async () => Promise.reject(new Error('offline'))) as unknown as typeof fetch });
    expect(await down.report('error', thrown('x'))).toBe(false);
  });

  it('reports to the Worker the lobby names, and nowhere without one', () => {
    expect(errorsEndpoint('https://trystero.example.workers.dev')).toBe('https://trystero.example.workers.dev/api/errors');
    expect(errorsEndpoint('wss://trystero.example.workers.dev/')).toBe('https://trystero.example.workers.dev/api/errors');
    expect(errorsEndpoint('')).toBeNull();
  });
});

describe('the off switch in a save', () => {
  it('is kept only as "off": on is the default and is not stored', () => {
    expect(sanitizeSettings({ ...DEFAULT_SETTINGS, errorReports: false }).errorReports).toBe(false);
    expect('errorReports' in sanitizeSettings({ ...DEFAULT_SETTINGS, errorReports: true })).toBe(false);
    expect('errorReports' in sanitizeSettings({ ...DEFAULT_SETTINGS, errorReports: 'no' })).toBe(false);
    expect('errorReports' in sanitizeSettings(DEFAULT_SETTINGS)).toBe(false);
  });
});
