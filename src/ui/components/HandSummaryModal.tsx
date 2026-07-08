// Per-hand scoring modal — orchestrates a per-game breakdown component and
// the shared "hand" / "match" total rows. Each game's specific breakdown
// lives under `./HandSummaryModal/`.
//
// Port of artifact/trystero.jsx:4517-4740.

import type { HandScoreResult, MatchState } from '../../core/types.js';
import type { GameId } from '../data/gameCatalog.js';
import { PostHorn } from './PostHorn.js';
import { BidTookDiffRows, BidTookRows } from './HandSummaryModal/BidBreakdowns.js';
import { BridgeBreakdown } from './HandSummaryModal/BridgeBreakdown.js';
import { HeartsBreakdown } from './HandSummaryModal/HeartsBreakdown.js';
import { ScoreRow, SeatHeader, SEATS } from './HandSummaryModal/primitives.js';
import { SpadesBreakdown } from './HandSummaryModal/SpadesBreakdown.js';
import { SuitsBreakdown } from './HandSummaryModal/SuitsBreakdown.js';

export interface HandSummaryModalProps {
  readonly gameId: GameId;
  readonly result: HandScoreResult;
  readonly match: MatchState;
  readonly playerNames: readonly [string, string, string, string];
  readonly gameOver: boolean;
  readonly winnerSeats: readonly number[] | null;
  readonly continueLabel?: string;
  readonly onContinue: () => void;
  readonly onReplay?: () => void;
}

export function HandSummaryModal({
  gameId,
  result,
  match,
  playerNames,
  gameOver,
  winnerSeats,
  continueLabel,
  onContinue,
  onReplay,
}: HandSummaryModalProps) {
  // V3 prefixed the game-over winner line with ✦ — small punchline that
  // tells the eye "this is the result" before the name registers.
  const heading = gameOver
    ? `✦ ${formatWinnerHeading(winnerSeats, playerNames)}`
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
        className="w-full overflow-y-auto rounded-lg p-8"
        style={{
          maxWidth: 720,
          maxHeight: '90vh',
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

        <SeatHeader playerNames={playerNames} />

        {gameId === 'sloppySeconds' && <SuitsBreakdown result={result} />}
        {gameId === 'ohHell' && <BidTookRows result={result} />}
        {gameId === 'wizard' && <BidTookDiffRows result={result} />}
        {gameId === 'hearts' && <HeartsBreakdown result={result} playerNames={playerNames} />}
        {gameId === 'spades' && (
          <SpadesBreakdown result={result} match={match} playerNames={playerNames} />
        )}
        {(gameId === 'bridge' || gameId === 'bridgeImps') && (
          <BridgeBreakdown result={result} playerNames={playerNames} />
        )}

        <ScoreRow
          label="hand"
          values={SEATS.map((s) => result.handScores[s])}
          highlight
        />
        <ScoreRow
          label="match"
          values={SEATS.map((s) => match.cumulativeScores[s])}
          big
        />

        <div className="mt-6 flex flex-col items-stretch gap-2 sm:flex-row">
          {onReplay && (
            <button
              type="button"
              onClick={onReplay}
              className="rounded-md border px-4 py-3 text-sm font-semibold uppercase tracking-widest transition-colors sm:flex-1"
              style={{
                background: 'transparent',
                color: 'var(--t-text-muted)',
                borderColor: 'var(--t-border-mid)',
                fontFamily: 'Outfit, sans-serif',
                letterSpacing: '0.18em',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.color = 'var(--t-gold-bright)';
                e.currentTarget.style.borderColor = 'var(--t-gold)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.color = 'var(--t-text-muted)';
                e.currentTarget.style.borderColor = 'var(--t-border-mid)';
              }}
            >
              Replay hand
            </button>
          )}
          <button
            type="button"
            onClick={onContinue}
            className="rounded-md border px-4 py-3 text-sm font-semibold uppercase tracking-widest transition-colors sm:flex-[2]"
            style={{
              background: 'transparent',
              color: 'var(--t-gold-bright)',
              borderColor: 'var(--t-gold)',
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
    // "You" conjugates as second person; any other name (a bot, or a named
    // hot-seat human) is third person. Keying off seat 0 was wrong whenever
    // the human sat elsewhere ("Slothrop win" / "You wins").
    return names[seat] === 'You' ? 'You win' : `${names[seat]} wins`;
  }
  const tied = winnerSeats.map((s) => names[s]).join(', ');
  return `${tied} tie`;
}
