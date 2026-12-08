// Take-backs (the 3.1 redesign). Two looks for two offers:
// - the misclick window (useMatch `takeBackKind === 'window'`), right after
//   the player's own bid, call, pass or card and before anyone else moves: a
//   gold pill fixed near the top of the viewport, so it never covers the hand
//   or the bidding box, and gone in a second and a half;
// - a solo rewind (`'rewind'`, one human against bots, on their turn): a quiet
//   button just above the hand that says how many take-backs the hand has left.

export function TakeBackButton({
  kind,
  left,
  onTakeBack,
}: {
  readonly kind: 'window' | 'rewind' | null;
  /** Solo: take-backs left this hand; null at a table without them. */
  readonly left: number | null;
  readonly onTakeBack: () => void;
}) {
  if (kind === null) return null;
  if (kind === 'rewind') {
    return (
      <div className="mt-3 flex justify-center">
        <button
          type="button"
          onClick={onTakeBack}
          aria-label={`Take back your last move (${left ?? 0} left this hand)`}
          className="t-hover-text min-h-11 rounded-full px-4 text-sm font-semibold"
          style={{ border: '1px solid var(--t-border-mid)', color: 'var(--t-gold)', fontFamily: 'Outfit, sans-serif' }}
        >
          Take back{left !== null ? ` · ${left} left` : ''}
        </button>
      </div>
    );
  }
  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-40 flex justify-center">
      <button
        type="button"
        onClick={onTakeBack}
        aria-label="Take back your last move"
        className="pointer-events-auto rounded-full px-5 text-[15px] font-semibold"
        style={{
          minHeight: 44,
          background: 'var(--t-gold-bright)',
          color: 'var(--t-bg)',
          fontFamily: 'Outfit, sans-serif',
          boxShadow: '0 4px 16px rgba(0, 0, 0, 0.5)',
        }}
      >
        Take back
      </button>
    </div>
  );
}
