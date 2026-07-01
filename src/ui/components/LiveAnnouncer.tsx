// Visually-hidden ARIA live region. Screen readers receive a short
// announcement when phase / trick / match events happen.

interface LiveAnnouncerProps {
  readonly message: string;
  /**
   * A monotonically-increasing counter bumped on every announcement. Two
   * consecutive identical messages (e.g. the same seat winning back-to-back
   * tricks) would otherwise leave the live region's text unchanged and go
   * un-announced; toggling an appended zero-width space on the nonce forces the
   * text node to change so the screen reader re-reads it. ZWSP is non-printing
   * and ignored by screen readers.
   */
  readonly nonce?: number;
}

export function LiveAnnouncer({ message, nonce = 0 }: LiveAnnouncerProps) {
  const content = message && nonce % 2 === 1 ? `${message}\u200B` : message;
  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      style={{
        position: 'absolute',
        width: 1,
        height: 1,
        padding: 0,
        margin: -1,
        overflow: 'hidden',
        clip: 'rect(0, 0, 0, 0)',
        whiteSpace: 'nowrap',
        border: 0,
      }}
    >
      {content}
    </div>
  );
}
