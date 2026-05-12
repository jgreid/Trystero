// Per-hand scoring modal. Sprint 1 ships the plain-trick variant (Whist:
// "took N tricks → N points"); Sprint 2 will add the SS / Hearts / bid-game
// variants. Port of artifact/trystero.jsx:4517-4740.

import type { HandScoreResult, MatchState } from '../../core/types.js';
import { PostHorn } from './PostHorn.js';

export interface HandSummaryModalProps {
  readonly result: HandScoreResult;
  readonly match: MatchState;
  readonly playerNames: readonly [string, string, string, string];
  readonly gameOver: boolean;
  readonly winnerSeats: readonly number[] | null;
  readonly continueLabel?: string;
  readonly onContinue: () => void;
}

export function HandSummaryModal({
  result,
  match,
  playerNames,
  gameOver,
  winnerSeats,
  continueLabel,
  onContinue,
}: HandSummaryModalProps) {
  const seats = [0, 1, 2, 3] as const;
  const heading = gameOver
    ? formatWinnerHeading(winnerSeats, playerNames)
    : 'The hand is scored';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'var(--t-modal-backdrop)' }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={gameOver ? 'Match complete' : 'Hand complete'}
        className="w-full rounded-lg p-8"
        style={{
          maxWidth: 720,
          background: 'var(--t-modal-bg)',
          border: '1px solid var(--t-gold)',
          boxShadow: '0 0 60px rgba(201,169,97,0.2)',
        }}
      >
        <div
          className="mb-6 flex items-center gap-3 border-b pb-4"
          style={{ borderColor: 'var(--t-border-mid)' }}
        >
          <PostHorn size={36} style={{ color: 'var(--t-gold)' }} />
          <div>
            <div
              className="text-xs font-semibold uppercase tracking-widest"
              style={{
                color: 'var(--t-text-muted)',
                fontFamily: 'Outfit, sans-serif',
                letterSpacing: '0.2em',
              }}
            >
              {gameOver ? 'match complete' : 'hand complete'}
            </div>
            <div
              className="text-3xl"
              style={{
                color: 'var(--t-text)',
                fontFamily: 'Cormorant Garamond, serif',
                fontStyle: 'italic',
              }}
            >
              {heading}
            </div>
          </div>
        </div>

        <div className="mb-6 space-y-1.5">
          <div
            className="grid grid-cols-5 gap-2 border-b pb-2 text-sm font-semibold uppercase tracking-widest"
            style={{
              color: 'var(--t-text-muted)',
              fontFamily: 'Outfit, sans-serif',
              borderColor: 'var(--t-border-soft)',
              letterSpacing: '0.16em',
            }}
          >
            <div></div>
            {seats.map((s) => (
              <div
                key={s}
                className="text-center"
                style={{ color: s === 0 ? 'var(--t-gold-bright)' : 'var(--t-text-3)' }}
              >
                {playerNames[s]}
              </div>
            ))}
          </div>

          <ScoreRow
            label="hand"
            values={seats.map((s) => result.handScores[s])}
            highlight
          />
          <ScoreRow
            label="match"
            values={seats.map((s) => match.cumulativeScores[s])}
            big
          />
        </div>

        <button
          type="button"
          onClick={onContinue}
          className="w-full rounded-md py-3 text-sm font-semibold uppercase tracking-widest transition-colors"
          style={{
            background: 'transparent',
            color: 'var(--t-gold-bright)',
            border: '1px solid var(--t-gold)',
            fontFamily: 'Outfit, sans-serif',
            letterSpacing: '0.18em',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'var(--t-gold)';
            e.currentTarget.style.color = '#0a0e1a';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'transparent';
            e.currentTarget.style.color = 'var(--t-gold-bright)';
          }}
        >
          {continueLabel ?? (gameOver ? 'New Match' : 'Next Hand')}
        </button>
      </div>
    </div>
  );
}

interface ScoreRowProps {
  readonly label: string;
  readonly values: readonly number[];
  readonly highlight?: boolean;
  readonly big?: boolean;
}

function ScoreRow({ label, values, highlight = false, big = false }: ScoreRowProps) {
  return (
    <div
      className="grid grid-cols-5 items-center gap-2 py-1"
      style={highlight ? { borderTop: '1px dashed var(--t-border-soft)' } : undefined}
    >
      <div
        className="text-xs font-semibold uppercase tracking-widest"
        style={{
          color: 'var(--t-text-muted)',
          fontFamily: 'Outfit, sans-serif',
          letterSpacing: '0.18em',
        }}
      >
        {label}
      </div>
      {values.map((v, i) => (
        <div
          key={i}
          className="text-center"
          style={{
            fontFamily: big ? 'Outfit, sans-serif' : 'JetBrains Mono, monospace',
            fontSize: big ? '1.85rem' : '1.15rem',
            fontWeight: big ? 600 : highlight ? 700 : 500,
            color: big ? 'var(--t-gold-bright)' : highlight ? 'var(--t-gold-bright)' : 'var(--t-text)',
            lineHeight: big ? 1.05 : undefined,
          }}
        >
          {v}
        </div>
      ))}
    </div>
  );
}

function formatWinnerHeading(
  winnerSeats: readonly number[] | null,
  names: readonly [string, string, string, string],
): string {
  if (!winnerSeats || winnerSeats.length === 0) return 'Match complete';
  if (winnerSeats.length === 1) {
    const seat = winnerSeats[0]!;
    return seat === 0 ? `${names[0]} win` : `${names[seat]} wins`;
  }
  const tied = winnerSeats.map((s) => names[s]).join(', ');
  return `${tied} tie`;
}
