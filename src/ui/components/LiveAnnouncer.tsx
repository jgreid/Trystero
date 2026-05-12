// Visually-hidden ARIA live region. Screen readers receive a short
// announcement when phase / trick / match events happen.

interface LiveAnnouncerProps {
  readonly message: string;
}

export function LiveAnnouncer({ message }: LiveAnnouncerProps) {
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
      {message}
    </div>
  );
}
