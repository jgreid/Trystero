// Compact "hand N · target X" badge that sits in the right-aside column.

interface MatchBadgeProps {
  readonly match: { handNumber: number; targetScore: number };
  readonly lowScoreWins: boolean;
  readonly currentHandSize: number;
  readonly handSizeVaries: boolean;
}

export function MatchBadge({
  match,
  lowScoreWins,
  currentHandSize,
  handSizeVaries,
}: MatchBadgeProps) {
  return (
    <div
      className="rounded-xl px-3 py-2 text-xs"
      style={{
        background: 'var(--t-panel-soft)',
        border: '1px solid var(--t-border-soft)',
        color: 'var(--t-text-muted)',
        fontFamily: 'Outfit, sans-serif',
        letterSpacing: '0.14em',
      }}
    >
      <span className="uppercase">hand</span>
      <span className="mx-1" style={{ color: 'var(--t-text)' }}>
        {match.handNumber}
      </span>
      {handSizeVaries && (
        <>
          <span className="uppercase">·</span>
          <span
            className="mx-1"
            style={{ color: 'var(--t-gold-mid)', fontFamily: 'JetBrains Mono, monospace' }}
            title="cards dealt this hand"
          >
            {currentHandSize}c
          </span>
        </>
      )}
      <span className="uppercase">·</span>
      <span className="mx-1 uppercase">target</span>
      <span style={{ color: 'var(--t-text)' }}>{match.targetScore}</span>
      {lowScoreWins && (
        <span
          className="ml-2 italic"
          style={{ color: 'var(--t-text-fade)', fontFamily: 'Cormorant Garamond, serif' }}
        >
          (low score wins)
        </span>
      )}
    </div>
  );
}
