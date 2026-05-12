// Muted post horn — the W.A.S.T.E. emblem. Verbatim from
// artifact/trystero.jsx:3236-3253.

interface PostHornProps {
  readonly size?: number;
  readonly muted?: boolean;
  readonly className?: string;
  readonly style?: React.CSSProperties;
}

export function PostHorn({ size = 28, muted = true, className, style }: PostHornProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={className}
      style={style}
      fill="none"
    >
      <path
        d="M 12 32 Q 12 18 26 18 L 42 18 Q 56 18 56 30 L 56 36 Q 56 42 50 42 L 44 42 L 44 36 L 50 36 L 50 30 Q 50 24 42 24 L 26 24 Q 18 24 18 32 Q 18 40 26 40 L 32 40 L 32 46 L 26 46 Q 12 46 12 32 Z"
        fill="currentColor"
      />
      {muted && (
        <rect x="36" y="14" width="4" height="34" fill="currentColor" transform="rotate(35 38 31)" />
      )}
      <circle cx="14" cy="32" r="3" fill="currentColor" />
    </svg>
  );
}
