// "Report a problem" (V3_HARDENING_PLAN G2): the new-issue URL carries the
// bug-report template with the diagnostics block filled in, and nothing else
// a tester would have to type twice.

import { describe, expect, it } from 'vitest';
import { NEW_ISSUE_URL, REPO_URL, TESTING_GUIDE_URL, issueBody, newIssueUrl } from '../../src/ui/data/reportProblem.js';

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
