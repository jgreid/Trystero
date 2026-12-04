// The nightly e2e flake tally (bin/e2e-flake-report.ts).
import { describe, expect, it } from 'vitest';
import { renderMarkdown, summarize, tallyRuns, type PlaywrightReport } from '../bin/e2e-flake-report.js';

// A Playwright JSON report as `--repeat-each 3 --retries 0` writes it: one
// `tests` entry per repetition, nested suites for `describe` blocks, and one
// entry per project for a spec that runs in both.
const report: PlaywrightReport = {
  suites: [
    {
      title: 'smoke.spec.ts',
      file: 'smoke.spec.ts',
      specs: [
        {
          title: 'app loads',
          tests: [
            { projectName: 'chromium', results: [{ status: 'passed' }] },
            { projectName: 'chromium', results: [{ status: 'passed' }] },
            { projectName: 'chromium', results: [{ status: 'passed' }] },
          ],
        },
      ],
    },
    {
      title: 'botWorker.spec.ts',
      file: 'botWorker.spec.ts',
      specs: [
        {
          title: 'four Strategists play without blocking the main thread',
          tests: [
            { projectName: 'chromium', results: [{ status: 'passed' }] },
            { projectName: 'chromium', results: [{ status: 'failed' }] },
            { projectName: 'chromium', results: [{ status: 'timedOut' }] },
            // The mobile project skips this spec: not an attempt.
            { projectName: 'mobile', results: [{ status: 'skipped' }] },
            { projectName: 'mobile', results: [{ status: 'skipped' }] },
            { projectName: 'mobile', results: [{ status: 'skipped' }] },
          ],
        },
      ],
    },
    {
      title: 'mobile.spec.ts',
      file: 'mobile.spec.ts',
      suites: [
        {
          title: 'phone layout',
          specs: [
            {
              title: 'local play fits',
              tests: [
                // With retries on, one test carries several results.
                { projectName: 'mobile', results: [{ status: 'failed' }, { status: 'passed' }] },
                { projectName: 'mobile', results: [{ status: 'passed' }] },
              ],
            },
          ],
        },
      ],
    },
  ],
};

describe('e2e flake report (bin/e2e-flake-report.ts)', () => {
  it('tallies every attempt per spec and project, skipping skipped ones, failures first', () => {
    const rows = tallyRuns(report);
    expect(rows).toEqual([
      { test: 'botWorker.spec.ts › four Strategists play without blocking the main thread', project: 'chromium', runs: 3, failed: 2 },
      { test: 'mobile.spec.ts › local play fits', project: 'mobile', runs: 3, failed: 1 },
      { test: 'smoke.spec.ts › app loads', project: 'chromium', runs: 3, failed: 0 },
    ]);
  });

  it('a spec nested in describe blocks inherits the file from its suite', () => {
    const rows = tallyRuns(report);
    expect(rows.find((r) => r.project === 'mobile')?.test).toBe('mobile.spec.ts › local play fits');
  });

  it('summarize counts attempts, failures and the tests that did not pass every time', () => {
    const s = summarize(tallyRuns(report));
    expect(s).toMatchObject({ runs: 9, failed: 3, flakyTests: 2 });
  });

  it('renders a verdict line and only the failing rows when something failed', () => {
    const md = renderMarkdown(summarize(tallyRuns(report)));
    expect(md).toContain('**3 of 9 attempts failed (33.3%) across 2 of 3 tests.**');
    expect(md).toContain('| botWorker.spec.ts › four Strategists play without blocking the main thread | chromium | 3 | 2 |');
    expect(md).toContain('| mobile.spec.ts › local play fits | mobile | 3 | 1 |');
    expect(md).not.toContain('app loads');
  });

  it('renders the whole table when nothing failed, and copes with an empty report', () => {
    const clean: PlaywrightReport = { suites: [report.suites![0]!] };
    const md = renderMarkdown(summarize(tallyRuns(clean)));
    expect(md).toContain('**1 tests × 3 runs: no failures.**');
    expect(md).toContain('| smoke.spec.ts › app loads | chromium | 3 | 0 |');
    expect(renderMarkdown(summarize(tallyRuns({})))).toContain('No test attempts were recorded.');
  });

  it('escapes a pipe in a test title so the table stays a table', () => {
    const r: PlaywrightReport = {
      suites: [{ title: 'x.spec.ts', file: 'x.spec.ts', specs: [{ title: 'a | b', tests: [{ projectName: 'chromium', results: [{ status: 'failed' }] }] }] }],
    };
    expect(renderMarkdown(summarize(tallyRuns(r)))).toContain('| x.spec.ts › a \\| b | chromium | 1 | 1 |');
  });
});
