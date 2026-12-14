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
  /** The score pad beside the badge already says the target ("Score to 500"): the badge is the hand's number alone. */
  readonly targetSaid?: boolean;
  readonly lowScoreWins: boolean;
  readonly currentHandSize: number;
  readonly handSizeVaries: boolean;
  /** No score target (Knockout Whist): the badge says how the match ends instead. */
  readonly endsByElimination?: boolean;
  /** The target counts hands (Duplicate Bridge (IMPs), Oh Hell): the badge reads "board 3 of 16". */
  readonly countsHands?: boolean;
  /** What a deal is called when hands are counted: "board" (Bridge) or "hand". */
  readonly noun?: 'board' | 'hand';
}

export function MatchBadge({
  handNumber,
  targetScore,
  targetSaid = false,
  lowScoreWins,
  currentHandSize,
  handSizeVaries,
  endsByElimination = false,
  countsHands = false,
  noun = 'board',
}: MatchBadgeProps) {
  return (
    <div
      // "Hand 3 · target 500" and no more: the first line a tight column drops (TrickLog); the score pad names the target.
      className={`t-match-badge first-letter:uppercase px-3 text-sm${countsHands || handSizeVaries || endsByElimination ? '' : ' t-tight-hide'}`}
      style={{
        color: 'var(--t-text-muted)',
        fontFamily: 'Outfit, sans-serif',
      }}
    >
      <span>{countsHands ? noun : 'hand'}</span>
      <span className="mx-1" style={{ color: 'var(--t-text)' }}>
        {handNumber}
      </span>
      {countsHands && (
        <>
          <span>of</span>
          <span className="mx-1" style={{ color: 'var(--t-text)' }}>
            {targetScore}
          </span>
        </>
      )}
      {handSizeVaries && (
        <>
          <span>·</span>
          <span
            className="mx-1"
            style={{ color: 'var(--t-gold-mid)', fontFamily: 'Outfit, sans-serif', fontVariantNumeric: 'tabular-nums' }}
            title="cards dealt this hand"
          >
            {currentHandSize}c
          </span>
        </>
      )}
      {!countsHands && !targetSaid && <span>·</span>}
      {countsHands || targetSaid ? null : endsByElimination ? (
        <span className="mx-1">last one standing</span>
      ) : (
        <>
          <span className="mx-1">target</span>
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
