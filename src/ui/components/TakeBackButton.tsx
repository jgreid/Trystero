// The misclick window's button (Trystero 4.0 take-backs, first slice): shown
// while useMatch's `canTakeBack` is true, i.e. right after the player's own
// bid, call, pass or card and before anyone else has moved. Fixed near the
// top of the viewport so it never covers the hand or the bidding box.

export function TakeBackButton({ visible, onTakeBack }: { readonly visible: boolean; readonly onTakeBack: () => void }) {
  if (!visible) return null;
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
          color: '#0a0f1d',
          fontFamily: 'Outfit, sans-serif',
          boxShadow: '0 4px 16px rgba(0, 0, 0, 0.5)',
        }}
      >
        Take back
      </button>
    </div>
  );
}
