// Take-backs (the 3.1 redesign): one slip, one place. It rides on the top edge
// of the dock (ActionDock's `slip`), over the corner of the felt nearest the
// hand, so it never moves the cards or the bidding box as it comes and goes
// and never covers the goal bar or the trick (smoke test 2026-12-08: the
// misclick pill was fixed to the top of the viewport and did both). Two offers
// share it:
// - the misclick window (useMatch `takeBackKind === 'window'`), right after
//   the player's own bid, call, pass or card and before anyone else moves,
//   gone in a second and a half: "Take back";
// - a solo rewind (`'rewind'`, one human against bots, on their turn), and a
//   table with friends (RemoteTakeBack): "Take back · N left".

/** The slip's place: `.t-fan-dock` is sticky, so it is the containing block. */
// From lg up the dock runs under the score column too, so the slip keeps to the felt's own (left) corner.
export const TAKE_BACK_SLIP = 't-slip absolute right-2 bottom-full z-10 mb-1.5 lg:left-2 lg:right-auto';
// A mouse's slip is as low as the south seat's line it sits beside, so it stands clear of a decision tray above it.
export const TAKE_BACK_PILL = 't-hover-text rounded-full px-4 text-sm font-semibold pointer-fine:min-h-[34px] min-h-11';
/** The count: dropped on a phone, where the full slip lay over the player's own card on the table (the button's name still says it). */
export const takeBackLeft = (left: number) => <span className="t-hide-phone"> · {left} left</span>;
export const TAKE_BACK_STYLE = {
  background: 'var(--t-bg)',
  border: '1px solid var(--t-gold)',
  color: 'var(--t-gold-bright)',
  fontFamily: 'Outfit, sans-serif',
  boxShadow: '0 4px 12px rgba(0, 0, 0, 0.45)',
} as const;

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
  const count = kind === 'rewind' && left !== null;
  return (
    <div className={TAKE_BACK_SLIP}>
      <button
        type="button"
        onClick={onTakeBack}
        aria-label={`Take back your last move${count ? ` (${left} left this hand)` : ''}`}
        className={TAKE_BACK_PILL}
        style={TAKE_BACK_STYLE}
      >
        Take back{count && takeBackLeft(left)}
      </button>
    </div>
  );
}
