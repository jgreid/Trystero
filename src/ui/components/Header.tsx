// Top-of-page chrome — the post horn, the title and the game, and the
// buttons on the right. The same in both apps (E10): local passes "change
// game" / "settings"; remote adds its status pill, session actions and
// "back to local", under the title "Trystero · Remote".

import { Suspense, lazy, type ReactNode } from 'react';
import { useLogSheet } from './logSheet.js';
import { PostHorn } from './PostHorn.js';

// The three table looks under review (wide-screen pass): a lazy chunk, so the
// switch and its stylesheet stay off the first paint.
const LookSwitch = lazy(() => import('./LookSwitch.js').then((m) => ({ default: m.LookSwitch })));

interface HeaderProps {
  readonly gameName: string;
  /** Defaults to "Trystero". */
  readonly title?: string;
  /** The right-hand side: HeaderButtons and anything else. */
  readonly children?: ReactNode;
}

export function Header({ gameName, title = 'Trystero', children }: HeaderProps) {
  const logSheet = useLogSheet();
  return (
    <header
      className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b pb-2 sm:mb-4"
      style={{ borderColor: 'var(--t-border-soft)' }}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 sm:gap-x-3">
        <PostHorn size={28} style={{ color: 'var(--t-gold)' }} />
        <h1 className="font-serif text-2xl italic sm:text-3xl" style={{ color: 'var(--t-gold-bright)' }}>
          {title}
        </h1>
        <span
          className="t-hide-phone text-xs uppercase tracking-widest"
          style={{ color: 'var(--t-text-muted)', letterSpacing: '0.08em' }}
        >
          · {gameName}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
        <Suspense fallback={null}>
          <LookSwitch />
        </Suspense>
        {children}
        {/* Below lg the log column folds into a sheet (TableLayout); this opens it. */}
        {logSheet.hasLog && (
          <span className="t-log-btn">
            <HeaderButton onClick={() => logSheet.setOpen(true)}>Scores</HeaderButton>
          </span>
        )}
      </div>
    </header>
  );
}

export function HeaderButton({
  onClick,
  short,
  children,
}: {
  readonly onClick: () => void;
  /** A shorter label for phones, so the header stays one row. */
  readonly short?: string;
  readonly children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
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
