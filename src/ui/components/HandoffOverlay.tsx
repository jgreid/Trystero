// Pass-and-play hot-seat handoff overlay. Shown when the active-human seat
// changes (e.g., between bidder seat 0 → seat 1 in Oh Hell, or between
// passers in Hearts). Hides the cards until the next human taps to confirm
// they're holding the device.

import { PostHorn } from './PostHorn.js';
import { useDialog } from '../hooks/useDialog.js';

interface HandoffOverlayProps {
  readonly toName: string;
  readonly subtitle?: string;
  readonly onContinue: () => void;
}

export function HandoffOverlay({ toName, subtitle, onContinue }: HandoffOverlayProps) {
  // No Esc: the overlay hides the next player's hand until they choose to
  // look. Focus is still trapped so Tab can't reach the table behind it.
  const dialogRef = useDialog<HTMLDivElement>();
  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      className="fixed inset-0 z-40 flex items-center justify-center p-6"
      style={{ background: 'rgba(0, 0, 0, 0.92)' }}
      role="dialog"
      aria-modal="true"
      aria-label={`Pass device to ${toName}`}
    >
      <div className="flex max-w-md flex-col items-center gap-6 text-center">
        <PostHorn size={64} style={{ color: 'var(--t-gold)' }} />
        <div
          className="text-2xl uppercase tracking-widest"
          style={{
            color: 'var(--t-text-muted)',
            fontFamily: 'Outfit, sans-serif',
            letterSpacing: '0.08em',
          }}
        >
          pass to
        </div>
        <div
          className="text-5xl italic"
          style={{
            color: 'var(--t-gold-bright)',
            fontFamily: 'Cormorant Garamond, serif',
          }}
        >
          {toName}
        </div>
        {subtitle && (
          <div
            className="text-base italic"
            style={{
              color: 'var(--t-text-muted)',
              fontFamily: 'Cormorant Garamond, serif',
            }}
          >
            {subtitle}
          </div>
        )}
        <button
          type="button"
          onClick={onContinue}
          className="t-hover-fill rounded-md border px-8 py-3 text-sm font-semibold uppercase tracking-widest transition-colors"
          style={{
            background: 'transparent',
            color: 'var(--t-gold-bright)',
            borderColor: 'var(--t-gold)',
            fontFamily: 'Outfit, sans-serif',
            letterSpacing: '0.08em',
          }}
        >
          ready
        </button>
      </div>
    </div>
  );
}
