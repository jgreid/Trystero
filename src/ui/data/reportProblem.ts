// "Report a problem" (V3_HARDENING_PLAN G2): a pre-filled new-issue link, no
// backend and no analytics. The body mirrors .github/ISSUE_TEMPLATE/bug_report.md
// with its diagnostics block already filled in — the same text "copy
// diagnostics" produces (data/diagnostics.ts) — so a tester's report arrives
// with the build, the mode and where the match was, and they only write what
// happened. The tester guide (docs/TESTING.md) is linked from the same place.

export const REPO_URL = 'https://github.com/jgreid/Trystero';
export const NEW_ISSUE_URL = `${REPO_URL}/issues/new`;
export const TESTING_GUIDE_URL = `${REPO_URL}/blob/main/docs/TESTING.md`;

/** Keeps the URL well inside every browser's limit; a crash stack is the only field that could grow. */
const MAX_DIAGNOSTICS_CHARS = 4000;

/** The issue body: the bug-report template's sections with the diagnostics pasted in. */
export function issueBody(diagnostics: string): string {
  const block =
    diagnostics.length > MAX_DIAGNOSTICS_CHARS
      ? `${diagnostics.slice(0, MAX_DIAGNOSTICS_CHARS)}\n… (cut at ${MAX_DIAGNOSTICS_CHARS} characters)`
      : diagnostics;
  return [
    '## What happened',
    '',
    '<!-- One or two sentences: what you did, what you expected, what you saw. -->',
    '',
    '## Steps to reproduce',
    '',
    '1.',
    '2.',
    '3.',
    '',
    '## Diagnostics',
    '',
    '```',
    block,
    '```',
    '',
    '## Device',
    '',
    '- Browser and version:',
    '- Phone / tablet / desktop:',
    '- Local play, or remote (created or invited)?',
    '',
  ].join('\n');
}

/** The new-issue URL with the template pre-filled; `title` is optional and the tester can change it. */
export function newIssueUrl(diagnostics: string, title = ''): string {
  const params = new URLSearchParams({ labels: 'bug', body: issueBody(diagnostics) });
  if (title !== '') params.set('title', title);
  return `${NEW_ISSUE_URL}?${params.toString()}`;
}
