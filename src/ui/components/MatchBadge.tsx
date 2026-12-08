// Compact "hand N · target X" badge that sits in the right-aside column.

interface MatchBadgeProps {
  /**
   * The 1-based number of the hand in progress. Source this from the current
   * HandState's handNumber, NOT MatchState.handNumber — the latter counts
   * COMPLETED hands (0 until the first finalize), so it reads one behind for
   * the whole hand.
   */
  readonly handNumber: number;
  readonly targetScore: number;
  readonly lowScoreWins: boolean;
  readonly currentHandSize: number;
  readonly handSizeVaries: boolean;
  /** No score target (Knockout Whist): the badge says how the match ends instead. */
  readonly endsByElimination?: boolean;
  /** The target counts hands (Bridge (Teams), Oh Hell): the badge reads "board 3 of 16". */
  readonly countsHands?: boolean;
  /** What a deal is called when hands are counted: "board" (Bridge) or "hand". */
  readonly noun?: 'board' | 'hand';
}

export function MatchBadge({
  handNumber,
  targetScore,
  lowScoreWins,
  currentHandSize,
  handSizeVaries,
  endsByElimination = false,
  countsHands = false,
  noun = 'board',
}: MatchBadgeProps) {
  return (
    <div
      className="rounded-xl px-3 py-2 text-xs"
      style={{
        background: 'var(--t-panel-soft)',
        border: '1px solid var(--t-border-soft)',
        color: 'var(--t-text-muted)',
        fontFamily: 'Outfit, sans-serif',
        letterSpacing: '0.06em',
      }}
    >
      <span className="uppercase">{countsHands ? noun : 'hand'}</span>
      <span className="mx-1" style={{ color: 'var(--t-text)' }}>
        {handNumber}
      </span>
      {countsHands && (
        <>
          <span className="uppercase">of</span>
          <span className="mx-1" style={{ color: 'var(--t-text)' }}>
            {targetScore}
          </span>
        </>
      )}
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
      {!countsHands && <span className="uppercase">·</span>}
      {countsHands ? null : endsByElimination ? (
        <span className="mx-1 uppercase">last one standing</span>
      ) : (
        <>
          <span className="mx-1 uppercase">target</span>
          <span style={{ color: 'var(--t-text)' }}>{targetScore}</span>
        </>
      )}
      {lowScoreWins && (
        <span
          className="ml-2 italic"
          style={{ color: 'var(--t-text-muted)', fontFamily: 'Cormorant Garamond, serif' }}
        >
          (low score wins)
        </span>
      )}
    </div>
  );
}
