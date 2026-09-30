// "Report a problem" (V3_HARDENING_PLAN G2): a link to a new GitHub issue with
// the diagnostics already in it. The href is computed in the click handler,
// from diagnostics read at that moment, and the browser then follows the
// link as an ordinary user-gesture navigation to a new tab — no `window.open`,
// so no popup blocker gets a say and nothing leaves the table.

import { newIssueUrl } from '../data/reportProblem.js';

interface ReportButtonProps {
  /** The diagnostics block to pre-fill (read at click time). */
  readonly diagnostics: () => string;
  readonly label?: string;
  readonly title?: string;
  readonly className?: string;
  readonly style?: React.CSSProperties;
}

export function ReportButton({ diagnostics, label = 'report a problem', title, className, style }: ReportButtonProps) {
  return (
    <a
      href={newIssueUrl('')}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
      style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none', ...style }}
      onClick={(e) => {
        e.currentTarget.href = newIssueUrl(diagnostics(), title ?? '');
      }}
    >
      {label}
    </a>
  );
}
