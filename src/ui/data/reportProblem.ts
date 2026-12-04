// "Report a problem" (V3_HARDENING_PLAN G2): a pre-filled new-issue link, no
// backend and no analytics. The body mirrors .github/ISSUE_TEMPLATE/bug_report.md
// with its diagnostics block already filled in — the same text "copy
// diagnostics" produces (data/diagnostics.ts) — so a tester's report arrives
// with the build, the mode and where the match was, and they only write what
// happened. The tester guide (docs/TESTING.md) is linked from the same place.
//
// GitHub only works while the repository is public, so a deployment for
// friends can send reports elsewhere (VITE_REPORT_TO, buildConfig.ts):
// `host` copies the same report to the clipboard for the tester to send to
// whoever invited them, and an email address opens a pre-filled email.

export const REPO_URL = 'https://github.com/jgreid/Trystero';
export const NEW_ISSUE_URL = `${REPO_URL}/issues/new`;
export const TESTING_GUIDE_URL = `${REPO_URL}/blob/main/docs/TESTING.md`;

/** Keeps the URL well inside every browser's limit; a crash stack is the only field that could grow. */
const MAX_DIAGNOSTICS_CHARS = 4000;

/** A mailto: link has a far smaller practical limit than a web URL; the clipboard carries the full block. */
const MAX_EMAIL_DIAGNOSTICS_CHARS = 1200;

/** The issue body: the bug-report template's sections with the diagnostics pasted in. */
export function issueBody(diagnostics: string, maxChars: number = MAX_DIAGNOSTICS_CHARS): string {
  const block =
    diagnostics.length > maxChars ? `${diagnostics.slice(0, maxChars)}\n… (cut at ${maxChars} characters)` : diagnostics;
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

export type ReportTarget =
  | { readonly kind: 'github' }
  | { readonly kind: 'host' }
  | { readonly kind: 'email'; readonly address: string };

/** Reads VITE_REPORT_TO: '' or `github` → GitHub issues, `host` → copy for the host, `x@y` → email. */
export function reportTarget(setting: string): ReportTarget {
  const value = setting.trim();
  if (value.toLowerCase() === 'host') return { kind: 'host' };
  if (/^[^\s@]+@[^\s@]+$/.test(value)) return { kind: 'email', address: value };
  return { kind: 'github' };
}

const reportSubject = (title: string): string => (title !== '' ? `Trystero problem: ${title}` : 'Trystero problem report');

/** The template without its HTML comment, which only GitHub hides. */
const plainBody = (diagnostics: string, maxChars: number): string =>
  issueBody(diagnostics, maxChars)
    .split('\n')
    .filter((line) => !line.startsWith('<!--'))
    .join('\n');

/** The report as plain text for the clipboard: a subject line, then the template with the diagnostics. */
export function plainReport(diagnostics: string, title = ''): string {
  return `${reportSubject(title)}\n\n${plainBody(diagnostics, MAX_DIAGNOSTICS_CHARS)}`;
}

/** A mailto: link to `address` carrying the report (diagnostics cut shorter than on GitHub). */
export function mailtoUrl(address: string, diagnostics: string, title = ''): string {
  const body = plainBody(diagnostics, MAX_EMAIL_DIAGNOSTICS_CHARS);
  return `mailto:${address}?subject=${encodeURIComponent(reportSubject(title))}&body=${encodeURIComponent(body)}`;
}
