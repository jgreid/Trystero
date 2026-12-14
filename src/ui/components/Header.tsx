// Top-of-page chrome — the post horn, the title and the game, and the
// buttons on the right. The same in both apps (E10): local passes "change
// game" / "settings"; remote adds its status pill, session actions and
// "back to local", under the title "Trystero · Remote".

import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { useLogSheet } from './logSheet.js';
import { PostHorn } from './PostHorn.js';

interface HeaderProps {
  readonly gameName: string;
  /** Defaults to "Trystero". */
  readonly title?: string;
  /**
   * The match's facts as caption and value ("Sheet", "Hand 3"): drawn only by
   * the Ledger look, whose header is a drawing's title block (looks.css).
   */
  readonly sheet?: readonly (readonly [caption: string, value: string])[];
  /**
   * The first-run question (NewToGame), on the wide table only (play.css `.t-ask`):
   * there it stands in this row, between the game's name and the buttons, so
   * the one-screen table does not give it a row for a trick and take it back.
   */
  readonly notice?: ReactNode;
  /** The right-hand side: HeaderButtons and anything else. */
  readonly children?: ReactNode;
}

export function Header({ gameName, title = 'Trystero', sheet, notice, children }: HeaderProps) {
  const logSheet = useLogSheet();
  // How wide the buttons are: on a phone held sideways they share the goal bar's line, which leaves them this room (play.css).
  const buttons = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = buttons.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => document.documentElement.style.setProperty('--t-head-w', `${el.offsetWidth}px`));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <header
      className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b pb-2 sm:mb-4"
      style={{ borderColor: 'var(--t-border-soft)' }}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 sm:gap-x-3">
        <PostHorn size={28} style={{ color: 'var(--t-gold)' }} />
        <h1 aria-label={title} className="font-serif text-2xl italic sm:text-3xl" style={{ color: 'var(--t-gold-bright)' }}>
          {/* A phone keeps the wordmark alone: "Trystero · Remote" ran under the friends' table's buttons there, and the "live" light beside it says the rest. */}
          {title.includes(' · ') ? <>{title.slice(0, title.indexOf(' · '))}<span className="t-hide-phone">{title.slice(title.indexOf(' · '))}</span></> : title}
        </h1>
        <span
          className="t-hide-phone text-xs uppercase tracking-widest"
          style={{ color: 'var(--t-text-muted)', letterSpacing: '0.08em' }}
        >
          <span className="t-dot">· </span>
          {gameName}
        </span>
        {sheet?.map(([k, v]) => (
          <span key={k} data-k={k} className="t-sheet hidden">
            {v}
          </span>
        ))}
      </div>
      {notice && <div className="t-ask hidden">{notice}</div>}
      <div ref={buttons} className="flex flex-wrap items-center gap-1.5 sm:gap-2">
        {/* The look back at the match: off the table until asked for. Shown where the log is a column (play.css),
            and first in the row, so the buttons after it stay where they were when it arrives. */}
        {logSheet.hasData && (
          <span className="t-data-btn hidden">
            <HeaderButton onClick={() => logSheet.setOpen('data')}>Data</HeaderButton>
          </span>
        )}
        {children}
        {/* Below lg the log column folds into a sheet (TableLayout); this opens it. */}
        {logSheet.hasLog && (
          <span className="t-log-btn">
            <HeaderButton onClick={() => logSheet.setOpen('log')}>Scores</HeaderButton>
          </span>
        )}
      </div>
    </header>
  );
}

export function HeaderButton({
  onClick,
  short,
  keys,
  children,
}: {
  readonly onClick: () => void;
  /** The button's keyboard shortcut: its tooltip says so (this was a standing legend in the score column). */
  readonly keys?: string;
  /** A shorter label for phones, so the header stays one row. */
  readonly short?: string;
  readonly children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      {...(keys ? { title: `Shortcut: ${keys}`, 'aria-keyshortcuts': keys } : {})}
      className="t-hover-outline min-h-11 whitespace-nowrap rounded-sm border px-2.5 py-1 text-xs font-semibold transition-colors sm:px-3 sm:text-sm"
      style={{
        background: 'transparent',
        color: 'var(--t-text-muted)',
        borderColor: 'var(--t-border-mid)',
        fontFamily: 'Outfit, sans-serif',
      }}
    >
      {short === undefined ? (
        children
      ) : (
        <>
          <span className="t-hide-phone">{children}</span>
          <span className="t-phone-only">{short}</span>
        </>
      )}
    </button>
  );
}
