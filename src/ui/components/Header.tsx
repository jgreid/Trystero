// Top-of-page chrome — the post horn, the title and the game, and the
// buttons on the right. The same in both apps (E10): local passes "change
// game" / "settings"; remote adds its status pill, session actions and
// "back to local", under the title "Trystero · Remote".

import type { ReactNode } from 'react';
import { PostHorn } from './PostHorn.js';

interface HeaderProps {
  readonly gameName: string;
  /** Defaults to "Trystero". */
  readonly title?: string;
  /** The right-hand side: HeaderButtons and anything else. */
  readonly children?: ReactNode;
}

export function Header({ gameName, title = 'Trystero', children }: HeaderProps) {
  return (
    <header
      className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b pb-2 sm:mb-4"
      style={{ borderColor: 'var(--t-border-soft)' }}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <PostHorn size={28} style={{ color: 'var(--t-gold)' }} />
        <h1 className="font-serif text-3xl italic" style={{ color: 'var(--t-gold-bright)' }}>
          {title}
        </h1>
        <span
          className="text-xs uppercase tracking-widest"
          style={{ color: 'var(--t-text-muted)', letterSpacing: '0.08em' }}
        >
          · {gameName}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </header>
  );
}

export function HeaderButton({
  onClick,
  children,
}: {
  readonly onClick: () => void;
  readonly children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="t-hover-outline min-h-11 whitespace-nowrap rounded-sm border px-3 py-1 text-xs font-semibold uppercase tracking-widest transition-colors"
      style={{
        background: 'transparent',
        color: 'var(--t-text-muted)',
        borderColor: 'var(--t-border-mid)',
        fontFamily: 'Outfit, sans-serif',
        letterSpacing: '0.08em',
      }}
    >
      {children}
    </button>
  );
}
