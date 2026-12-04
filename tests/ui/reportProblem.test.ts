// "Report a problem" (V3_HARDENING_PLAN G2): the new-issue URL carries the
// bug-report template with the diagnostics block filled in, and nothing else
// a tester would have to type twice. A build for friends of a private
// repository sends the same report to the host instead (VITE_REPORT_TO):
// reportTarget, plainReport and mailtoUrl.

import { describe, expect, it } from 'vitest';
import {
  NEW_ISSUE_URL,
  REPO_URL,
  TESTING_GUIDE_URL,
  issueBody,
  mailtoUrl,
  newIssueUrl,
  plainReport,
  reportTarget,
} from '../../src/ui/data/reportProblem.js';

const diagnostics = 'trystero: 3.0.0 (abc1234)\nmode: local\ngame: hearts\nseed: 42';

describe('newIssueUrl (G2)', () => {
  it('points at the repository\'s new-issue page with the bug label and the template sections', () => {
    const url = new URL(newIssueUrl(diagnostics));
    expect(url.origin + url.pathname).toBe(NEW_ISSUE_URL);
    expect(NEW_ISSUE_URL.startsWith(REPO_URL)).toBe(true);
    expect(url.searchParams.get('labels')).toBe('bug');
    const body = url.searchParams.get('body')!;
    for (const heading of ['## What happened', '## Steps to reproduce', '## Diagnostics', '## Device']) {
      expect(body).toContain(heading);
    }
    // The diagnostics sit inside the template's fenced block, verbatim.
    expect(body).toContain('```\n' + diagnostics + '\n```');
    expect(url.searchParams.get('title')).toBeNull();
  });

  it('carries a title when given one, and the tester guide link stays on the repository', () => {
    const url = new URL(newIssueUrl(diagnostics, 'Crash: kaboom'));
    expect(url.searchParams.get('title')).toBe('Crash: kaboom');
    expect(TESTING_GUIDE_URL).toBe(`${REPO_URL}/blob/main/docs/TESTING.md`);
  });

  it('caps a runaway diagnostics block so the URL stays openable', () => {
    const huge = 'x'.repeat(20_000);
    const body = issueBody(huge);
    expect(body.length).toBeLessThan(5_000);
    expect(body).toContain('… (cut at 4000 characters)');
    expect(newIssueUrl(huge).length).toBeLessThan(8_000);
  });
});

describe('reportTarget (VITE_REPORT_TO)', () => {
  it('reads unset and `github` as GitHub, `host` as the host, an address as email', () => {
    expect(reportTarget('')).toEqual({ kind: 'github' });
    expect(reportTarget('github')).toEqual({ kind: 'github' });
    expect(reportTarget(' Host ')).toEqual({ kind: 'host' });
    expect(reportTarget('host@example.com')).toEqual({ kind: 'email', address: 'host@example.com' });
    // Anything else falls back to the default rather than to a broken link.
    expect(reportTarget('not an address')).toEqual({ kind: 'github' });
  });
});

describe('plainReport and mailtoUrl', () => {
  it('the clipboard report has a subject line, the sections and the diagnostics, without the HTML comment', () => {
    const text = plainReport(diagnostics, 'Crash: kaboom');
    expect(text.startsWith('Trystero problem: Crash: kaboom\n')).toBe(true);
    expect(text).toContain('## What happened');
    expect(text).toContain('```\n' + diagnostics + '\n```');
    expect(text).not.toContain('<!--');
    expect(plainReport(diagnostics).startsWith('Trystero problem report\n')).toBe(true);
  });

  it('the email link carries subject and body, and keeps a long block short enough for a mail client', () => {
    const url = mailtoUrl('host@example.com', diagnostics, 'Crash: kaboom');
    expect(url.startsWith('mailto:host@example.com?')).toBe(true);
    const params = new URLSearchParams(url.slice(url.indexOf('?') + 1));
    expect(params.get('subject')).toBe('Trystero problem: Crash: kaboom');
    expect(params.get('body')).toContain(diagnostics);
    const long = mailtoUrl('host@example.com', 'x'.repeat(20_000));
    expect(decodeURIComponent(long)).toContain('… (cut at 1200 characters)');
    expect(long.length).toBeLessThan(2_000);
  });
});
