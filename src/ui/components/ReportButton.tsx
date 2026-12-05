// "Report a problem" (V3_HARDENING_PLAN G2): the report with the diagnostics
// already in it, sent where this build says (VITE_REPORT_TO, buildConfig.ts):
//   - GitHub (the default): a link to a new issue. The href is computed in the
//     click handler, from diagnostics read at that moment, and the browser then
//     follows the link as an ordinary user-gesture navigation to a new tab — no
//     `window.open`, so no popup blocker gets a say and nothing leaves the table.
//   - an email address: a mailto: link built the same way; the full report is
//     also copied, because a mail client may cut a long link.
//   - `host`: a button that copies the report, for the tester to send to
//     whoever invited them (a private repository's issue page is a 404 to them).

import { useEffect, useRef, useState } from 'react';
import { BUILT_IN_REPORT_TO } from '../data/buildConfig.js';
import { mailtoUrl, newIssueUrl, plainReport, reportTarget } from '../data/reportProblem.js';
import { copyText } from '../data/share.js';

interface ReportButtonProps {
  /** The diagnostics block to pre-fill (read at click time). */
  readonly diagnostics: () => string;
  readonly label?: string;
  readonly title?: string;
  readonly className?: string;
  readonly style?: React.CSSProperties;
  /** Where reports go; defaults to the build's VITE_REPORT_TO. */
  readonly reportTo?: string;
}

const FEEDBACK_MS = 5000;

export function ReportButton({
  diagnostics,
  label = 'report a problem',
  title,
  className,
  style,
  reportTo = BUILT_IN_REPORT_TO,
}: ReportButtonProps) {
  const target = reportTarget(reportTo);
  const [copied, setCopied] = useState<boolean | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );

  if (target.kind === 'host') {
    const onClick = async () => {
      const ok = await copyText(plainReport(diagnostics(), title ?? ''));
      setCopied(ok);
      if (timer.current !== null) clearTimeout(timer.current);
      // A failure stays up: the tester needs to read it and act.
      if (ok) timer.current = setTimeout(() => setCopied(null), FEEDBACK_MS);
    };
    const shown =
      copied === true ? 'copied: send it to your host' : copied === false ? 'use copy diagnostics instead' : label;
    return (
      <button
        type="button"
        onClick={() => void onClick()}
        className={className}
        style={style}
        aria-live="polite"
        title="Copies a problem report with the diagnostics. Paste it into a message to whoever invited you."
      >
        {shown}
      </button>
    );
  }

  const hrefFor = (diag: string): string =>
    target.kind === 'email' ? mailtoUrl(target.address, diag, title ?? '') : newIssueUrl(diag, title ?? '');
  return (
    <a
      href={hrefFor('')}
      {...(target.kind === 'github' ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      className={className}
      style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none', ...style }}
      onClick={(e) => {
        const diag = diagnostics();
        e.currentTarget.href = hrefFor(diag);
        if (target.kind === 'email') void copyText(plainReport(diag, title ?? ''));
      }}
    >
      {label}
    </a>
  );
}
