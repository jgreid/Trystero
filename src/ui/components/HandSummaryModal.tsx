// Per-hand scoring modal — orchestrates a per-game breakdown component and
// the shared "hand" / "match" total rows. Each game's specific breakdown
// lives under `./HandSummaryModal/`.
//
// Port of artifact/trystero.jsx:4517-4740.

import type { HandScoreResult, HandState, MatchState, Partnerships, SeatIndex } from '../../core/types.js';
import { GAMES } from '../../games/index.js';
import type { GameId } from '../data/gameCatalog.js';
import { PostHorn } from './PostHorn.js';
import { BidTookDiffRows, BidTookRows } from './HandSummaryModal/BidBreakdowns.js';
import { FiveHundredBreakdown, fiveHundredHandRow } from './HandSummaryModal/FiveHundredBreakdown.js';
import { PitchBreakdown } from './HandSummaryModal/PitchBreakdown.js';
import { BidWhistBreakdown } from './HandSummaryModal/BidWhistBreakdown.js';
import { PinochleBreakdown } from './HandSummaryModal/PinochleBreakdown.js';
import { BridgeBreakdown } from './HandSummaryModal/BridgeBreakdown.js';
import { HandRecap } from './HandSummaryModal/HandRecap.js';
import { HandPicture } from './HandSummaryModal/HandPicture.js';
import { HeartsBreakdown, heartsHandRow } from './HandSummaryModal/HeartsBreakdown.js';
import { BlackMariaBreakdown } from './HandSummaryModal/BlackMariaBreakdown.js';
import { ScoreRow, SeatHeader } from './HandSummaryModal/primitives.js';
import { NinetyNineBreakdown } from './HandSummaryModal/NinetyNineBreakdown.js';
import { playingSeats } from '../../core/types.js';
import { SpadesBreakdown } from './HandSummaryModal/SpadesBreakdown.js';
import { SuitsBreakdown } from './HandSummaryModal/SuitsBreakdown.js';
import { useDialog } from '../hooks/useDialog.js';
import { handStory } from '../data/handStory.js';
import { FeedbackPrompt, type FeedbackContext } from './FeedbackPrompt.js';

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
  /** The scored hand: shows the recap of all four hands as dealt. */
  readonly hand?: HandState;
  /** Whose seat is at the bottom of the recap. */
  readonly viewerSeat?: SeatIndex;
  /** The playtest thumbs: where to send them and what to send with them. Absent, no prompt. */
  readonly feedback?: { readonly endpoint: string; readonly context: FeedbackContext };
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
  hand,
  viewerSeat = 0,
  feedback,
}: HandSummaryModalProps) {
  // V3 prefixed the game-over winner line with ✦ — small punchline that
  // tells the eye "this is the result" before the name registers.
  // Esc is the Continue button (E8: every dialog traps focus and closes on Esc).
  const dialogRef = useDialog<HTMLDivElement>(onContinue);
  // The seats at the table: Ninety-Nine's empty chair gets no column.
  const seats = playingSeats(GAMES[gameId]);
  // 3.1 redesign "moments": one sentence about the turning point, above the numbers.
  const story = hand ? handStory({ gameId, def: GAMES[gameId], hand, viewerSeat, playerNames, match }) : null;
  const heading = gameOver
    ? `✦ ${formatWinnerHeading(winnerSeats, playerNames, GAMES[gameId].partnerships)}`
    : 'The hand is scored';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'var(--t-modal-backdrop)' }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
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
        {gameOver && winnerSeats?.includes(viewerSeat) && <SuitShower />}
        <div
          className="mb-6 flex items-center gap-3 border-b pb-4"
          style={{ borderColor: 'var(--t-border-mid)' }}
        >
          <PostHorn size={36} style={{ color: 'var(--t-gold)' }} />
          <div>
            <div
              className="text-xs font-semibold"
              style={{
                color: 'var(--t-text-muted)',
                fontFamily: 'Outfit, sans-serif',
              }}
            >
              {gameOver ? 'Match complete' : 'Hand complete'}
            </div>
            <div
              className={gameOver ? 't-moment text-4xl' : 'text-3xl'}
              style={{
                color: gameOver ? 'var(--t-gold-bright)' : 'var(--t-text)',
                fontFamily: 'Cormorant Garamond, serif',
                fontStyle: 'italic',
              }}
            >
              {heading}
            </div>
          </div>
        </div>

        {story && (
          <p className="t-hand-story -mt-2 mb-5 text-lg leading-snug" style={{ color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif' }}>
            {story}
          </p>
        )}

        <HandPicture def={GAMES[gameId]} result={result} match={match} playerNames={playerNames} seats={seats} viewerSeat={viewerSeat} {...(hand ? { hand } : {})} />

        <SeatHeader playerNames={playerNames} seats={seats} />

        {gameId === 'sloppySeconds' && <SuitsBreakdown result={result} />}
        {(gameId === 'ohHell' || gameId === 'contractWhist') && <BidTookRows result={result} />}
        {(gameId === 'wizard' || gameId === 'romanianWhist') && <BidTookDiffRows result={result} />}
        {gameId === 'hearts' && <HeartsBreakdown result={result} match={match} playerNames={playerNames} />}
        {gameId === 'spades' && (
          <SpadesBreakdown result={result} match={match} playerNames={playerNames} />
        )}
        {(gameId === 'bridge' || gameId === 'bridgeImps') && (
          <BridgeBreakdown result={result} playerNames={playerNames} />
        )}
        {gameId === 'blackMaria' && <BlackMariaBreakdown result={result} seats={seats} playerNames={playerNames} />}
        {gameId === 'ninetyNine' && <NinetyNineBreakdown result={result} seats={seats} {...(hand ? { hand } : {})} />}
        {gameId === 'fiveHundred' && <FiveHundredBreakdown result={result} match={match} playerNames={playerNames} />}
        {gameId === 'pitch' && <PitchBreakdown result={result} playerNames={playerNames} />}
        {gameId === 'bidWhist' && <BidWhistBreakdown result={result} playerNames={playerNames} />}
        {gameId === 'pinochle' && <PinochleBreakdown result={result} playerNames={playerNames} />}

        <ScoreRow
          label="hand"
          values={
            gameId === 'fiveHundred'
              ? seats.map((s) => fiveHundredHandRow(result, match)[s]!)
              : gameId === 'hearts'
                ? seats.map((s) => heartsHandRow(result, match)[s]!)
                : seats.map((s) => result.handScores[s])
          }
          highlight
        />
        <ScoreRow
          label="match"
          values={seats.map((s) => match.cumulativeScores[s])}
          big
        />

        {feedback !== undefined && (
          <FeedbackPrompt
            // A fresh prompt (and entry) per hand, even if the modal stays mounted.
            key={`${feedback.context.kind}:${feedback.context.hand ?? ''}`}
            endpoint={feedback.endpoint}
            context={feedback.context}
            question={gameOver ? 'How was that game?' : 'How was that hand?'}
          />
        )}

        {hand !== undefined && <HandRecap hand={hand} playerNames={playerNames} viewerSeat={viewerSeat} players={seats.length === 3 ? 3 : 4} {...(gameId === 'pitch' ? { declarerWord: 'pitcher' } : gameId === 'bidWhist' || gameId === 'pinochle' ? { declarerWord: 'bidder' } : {})} />}

        <div className="mt-6 flex flex-col items-stretch gap-2 sm:flex-row">
          {onReplay && (
            <button
              type="button"
              onClick={onReplay}
              className="t-hover-outline rounded-md border px-4 py-3 text-sm font-semibold uppercase tracking-widest transition-colors sm:flex-1"
              style={{
                background: 'transparent',
                color: 'var(--t-text-muted)',
                borderColor: 'var(--t-border-mid)',
                fontFamily: 'Outfit, sans-serif',
                letterSpacing: '0.08em',
              }}
            >
              Replay hand
            </button>
          )}
          <button
            type="button"
            onClick={onContinue}
            className="t-hover-fill rounded-md border px-4 py-3 text-sm font-semibold uppercase tracking-widest transition-colors sm:flex-2"
            style={{
              background: 'transparent',
              color: 'var(--t-gold-bright)',
              borderColor: 'var(--t-gold)',
              fontFamily: 'Outfit, sans-serif',
              letterSpacing: '0.08em',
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
  partnerships?: Partnerships,
): string {
  if (!winnerSeats || winnerSeats.length === 0) return 'Match complete';
  // A partnership's two seats won together; it is not a tie.
  const pair = partnerships?.find(
    ([a, b]) => winnerSeats.length === 2 && winnerSeats.includes(a) && winnerSeats.includes(b),
  );
  if (pair) {
    const [a, b] = names[pair[1]] === 'You' ? [pair[1], pair[0]] : [pair[0], pair[1]];
    return `${names[a]} and ${names[b]} win`;
  }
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

/**
 * The winner's moment: when the viewer wins the match, the four suits rain
 * down over the summary once. Positions come from the index, not a random
 * number, so every render is the same; the reduce-motion rules still it.
 */
function SuitShower() {
  const suits = ['♠', '♥', '♦', '♣'] as const;
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
      {Array.from({ length: 28 }, (_, i) => (
        <span
          key={i}
          className="t-fall absolute text-3xl"
          style={{
            left: `${(i * 37) % 100}%`,
            top: '-3rem',
            color: i % 4 === 1 || i % 4 === 2 ? 'var(--t-red)' : 'var(--t-gold-bright)',
            animationDelay: `${(i % 7) * 0.22}s`,
            animationDuration: `${2.6 + (i % 5) * 0.35}s`,
          }}
        >
          {suits[i % 4]}
        </span>
      ))}
    </div>
  );
}
