// Top-of-page chrome — title + "change game" / "settings" buttons.
//
// Pure presentational; takes callbacks for the two button actions and the
// current game name (already resolved by the caller from settings.gameId).
// Lives in its own file so RemoteApp can adopt the same chrome without
// reaching into App.tsx.

import { PostHorn } from './PostHorn.js';

interface HeaderProps {
  readonly gameName: string;
  readonly onChangeGame: () => void;
  readonly onOpenSettings: () => void;
}

export function Header({ gameName, onChangeGame, onOpenSettings }: HeaderProps) {
  return (
    <header
      className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b pb-2"
      style={{ borderColor: 'var(--t-border-soft)' }}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <PostHorn size={28} style={{ color: 'var(--t-gold)' }} />
        <h1 className="font-serif text-3xl italic" style={{ color: 'var(--t-gold-bright)' }}>
          Trystero
        </h1>
        <span
          className="text-xs uppercase tracking-widest"
          style={{ color: 'var(--t-text-muted)', letterSpacing: '0.2em' }}
        >
          · {gameName}
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        <HeaderButton onClick={onChangeGame}>change game</HeaderButton>
        <HeaderButton onClick={onOpenSettings}>settings</HeaderButton>
      </div>
    </header>
  );
}

function HeaderButton({
  onClick,
  children,
}: {
  readonly onClick: () => void;
  readonly children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="whitespace-nowrap rounded-sm border px-3 py-1 text-xs font-semibold uppercase tracking-widest transition-colors"
      style={{
        background: 'transparent',
        color: 'var(--t-text-muted)',
        borderColor: 'var(--t-border-mid)',
        fontFamily: 'Outfit, sans-serif',
        letterSpacing: '0.2em',
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.color = 'var(--t-gold-bright)';
        e.currentTarget.style.borderColor = 'var(--t-gold)';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.color = 'var(--t-text-muted)';
        e.currentTarget.style.borderColor = 'var(--t-border-mid)';
      }}
    >
      {children}
    </button>
  );
}
