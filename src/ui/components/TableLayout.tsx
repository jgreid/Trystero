// The table page's layout (the 3.1 redesign, step 3), the same in all three apps:
// the felt with the decision tray and the hand directly under it, and the log
// (scores, the auction, tricks, stats) beside it on a wide screen. Below lg
// the log folds into a bottom sheet that the header's "Scores" button opens
// (state in logSheet.ts, provided by AppShell), so a phone shows the table and
// the hand and nothing scrolls under them.

import { useEffect, type ReactNode } from 'react';
import { backdropClose, useDialog } from '../hooks/useDialog.js';
import { useLogSheet } from './logSheet.js';

// What moves on the table, and the table on a phone held sideways: fetched with the first table, not with the first paint.
void import('../styles/play.css');

interface TableLayoutProps {
  /** The goal bar and the felt (Table). */
  readonly table: ReactNode;
  /** Under the felt: the take-back slip, the decision tray and the hand (ActionDock). */
  readonly dock: ReactNode;
  /** The log column's panels (Sidebar, stats, observation controls). */
  readonly log: ReactNode;
  /** Anything after the dock in the table column (status lines, result cards). */
  readonly after?: ReactNode;
}

export function TableLayout({ table, dock, log, after }: TableLayoutProps) {
  const { open, setOpen, setHasLog } = useLogSheet();
  useEffect(() => {
    setHasLog(true);
    return () => setHasLog(false);
  }, [setHasLog]);
  return (
    <>
      <div className="t-layout grid gap-3">
        <main className="min-w-0">
          {table}
          {dock}
          {after}
        </main>
        <aside className="t-log hidden space-y-3 lg:block" aria-label="Scores and history">
          {log}
        </aside>
      </div>
      {open && <LogSheet onClose={() => setOpen(false)}>{log}</LogSheet>}
    </>
  );
}

/** The phone's log: a bottom sheet over the table, dismissed by its button, Escape or the backdrop. */
export function LogSheet({ onClose, children }: { readonly onClose: () => void; readonly children: ReactNode }) {
  const ref = useDialog<HTMLDivElement>(onClose);
  return (
    <div role="presentation" className="t-log-wrap fixed inset-0 z-50 flex flex-col justify-end" style={{ background: 'rgba(4, 7, 15, 0.6)' }} onClick={backdropClose(onClose)}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label="Scores and history"
        tabIndex={-1}
        className="t-log-sheet relative max-h-[85vh] overflow-y-auto rounded-t-2xl px-4 pt-2 outline-none"
        style={{ background: 'var(--t-bg)', borderTop: '1px solid var(--t-border-mid)', paddingBottom: 'calc(1.5rem + var(--t-safe-bottom, 0px))' }}
      >
        <div className="sticky top-0 z-10 -mx-4 mb-3 flex items-center justify-between px-4 pb-2 pt-1" style={{ background: 'var(--t-bg)' }}>
          <span aria-hidden="true" className="absolute left-1/2 top-0 h-1 w-10 -translate-x-1/2 rounded-full" style={{ background: 'var(--t-border-mid)' }} />
          <h2 className="m-0 mt-2 text-base font-semibold" style={{ color: 'var(--t-text)', fontFamily: 'Outfit, sans-serif' }}>
            Scores and history
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="t-hover-text mt-2 min-h-11 rounded-full px-4 text-sm font-semibold"
            style={{ border: '1px solid var(--t-border-mid)', color: 'var(--t-gold)' }}
          >
            Back to the table
          </button>
        </div>
        <div className="space-y-3">{children}</div>
      </div>
    </div>
  );
}
