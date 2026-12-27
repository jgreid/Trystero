// The hand summary: one layout for every game, look and size.
//  - the heading is the hand's turning point, in a sentence;
//  - then the score, the thing the player came to read: one score sheet, a
//    player a line (a partnership a line where the sides are pairs), with the
//    game's own figures, what the hand scored, the bar to the target and the total;
//  - under it the hand trick by trick;
//  - beside them (under them on a narrow screen) the four hands as dealt;
//  - and at the foot the way on, with the playtest thumbs beside it.
// Each game's own figures live under `./HandSummaryModal/`.

import { LESSONS } from '../data/lessons.js';
import '../styles/summary.css';
import type { GameDef, HandScoreResult, HandState, MatchState, Partnerships, SeatIndex } from '../../core/types.js';
import { GAMES } from '../../games/index.js';
import type { GameId } from '../data/gameCatalog.js';
import { BidTookDiffRows, BidTookRows, RoseCalls, RoseRows } from './HandSummaryModal/BidBreakdowns.js';
import { FiveHundredBreakdown } from './HandSummaryModal/FiveHundredBreakdown.js';
import { handRow } from './HandSummaryModal/handRow.js';
import { PitchBreakdown } from './HandSummaryModal/PitchBreakdown.js';
import { BidWhistBreakdown } from './HandSummaryModal/BidWhistBreakdown.js';
import { PinochleBreakdown, PinochleColumns, pinochleWhy } from './HandSummaryModal/PinochleBreakdown.js';
import { RookBreakdown, rookWhy } from './HandSummaryModal/RookBreakdown.js';
import { HandRecap } from './HandSummaryModal/HandRecap.js';
import { hasRace, TrickChart } from './HandSummaryModal/HandPicture.js';
import { HeartsBreakdown, HeartsMoonNote } from './HandSummaryModal/HeartsBreakdown.js';
import { BlackMariaBreakdown, BlackMariaMoonNote } from './HandSummaryModal/BlackMariaBreakdown.js';
import { NameColumn, ScoreColumns, Sheet } from './HandSummaryModal/primitives.js';
import { NinetyNineBreakdown } from './HandSummaryModal/NinetyNineBreakdown.js';
import { playingSeats } from '../../core/types.js';
import { SpadesBreakdown, SpadesColumns } from './HandSummaryModal/SpadesBreakdown.js';
import { SuitsBreakdown } from './HandSummaryModal/SuitsBreakdown.js';
import { Suspense, lazy, useEffect } from 'react';
import { useDialog } from '../hooks/useDialog.js';
import { useFit } from '../hooks/useFit.js';
import { handNoun } from '../data/handNoun.js';
import type { ScoredBoard } from '../data/impScorecard.js';
import { handStory } from '../data/handStory.js';
import { FeedbackPrompt, type FeedbackContext } from './FeedbackPrompt.js';
import { betaOf, betaRules } from '../data/beta.js';

// Skat's breakdown (the value's sum, the skat): only that game asks for it.
// Bridge's contract line and field sheet: only Bridge's, so off the other games' summaries.
const BridgeBreakdown = lazy(() => import('./HandSummaryModal/BridgeBreakdown.js').then((m) => ({ default: m.BridgeBreakdown })));
const SkatBreakdown = lazy(() => import('./HandSummaryModal/SkatBreakdown.js'));

export interface HandSummaryModalProps {
  readonly gameId: GameId;
  readonly result: HandScoreResult;
  readonly match: MatchState;
  readonly playerNames: readonly [string, string, string, string];
  /** The game at this table's size, when that is not the catalogue's four. */
  readonly def?: GameDef;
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
  /** Every board of the match so far, this one included: a match scored in IMPs ends on its scorecard. */
  readonly boards?: readonly ScoredBoard[];
  /** The hand was a guided one (4.0): say how it was scored. */
  readonly lesson?: boolean;
  /** At the end of a match: the player's record at this game with this match counted ("3 wins, 2 losses"). */
  readonly record?: string | null;
  /** At the end of a match: the one thing it changed between the player and a regular ("That ends Katje's run of 3 over you."). */
  readonly rivalry?: string | null;
  /** A regular's last word on the finished match (Claude-powered regulars, off by default); null for none. */
  readonly lastWord?: { readonly name: string; readonly text: string } | null;
  /** The player has the table's sound on: the end of a match has its notes. */
  readonly sound?: boolean;
}

// A co-operative lot's orders, each met or missed: the same list the score column keeps.
// Duplicate Bridge's match scorecard, on the match-complete summary only.
// A beta game's question beside the thumbs (its own chunk: this one is at its size budget).
const BetaPrompt = lazy(() => import('./BetaPrompt.js'));
const ImpScorecard = lazy(() => import('./ImpScorecard.js'));
const OrdersBoard = lazy(() => import('./CoopTable.js').then((m) => ({ default: m.OrdersBoard })));

export function HandSummaryModal({
  gameId,
  def: sized,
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
  boards,
  lesson = false,
  record = null,
  rivalry = null,
  lastWord = null,
  sound = false,
}: HandSummaryModalProps) {
  const def = sized ?? GAMES[gameId];
  // Esc is the Continue button (E8: every dialog traps focus and closes on Esc).
  const dialogRef = useDialog<HTMLDivElement>(onContinue);
  // Fitted to the window (hooks/useFit.ts; summary.css answers `data-fit`).
  const fitRef = useFit<HTMLDivElement>(3);
  // The seats at the table: Ninety-Nine's empty chair gets no column.
  const seats = playingSeats(def);
  // A beta game (data/beta.ts) asks its question of the hand beside the thumbs.
  const beta = betaOf(gameId);
  // 3.1 redesign "moments": one sentence about the turning point, above the numbers.
  const story = hand ? handStory({ gameId, def: def, hand, viewerSeat, playerNames, match }) : null;
  // The result from the player's chair. A hand's heading is its turning point (the story), so
  // nothing says "the hand is scored" over a sentence that says how; a match names who won it,
  // in gold only when that is the viewer's side (gold is for what is yours and live).
  const won = winnerSeats?.includes(viewerSeat) === true;
  // A co-operative sitting has no winner among the seats: it says how far the table got.
  const lots = match.cumulativeScores[viewerSeat] ?? 0;
  const heading = gameOver
    ? def.coop ? `${lots === 1 ? 'One lot' : `${lots} lots`} cleared` : formatWinnerHeading(winnerSeats, playerNames, def.partnerships)
    : (story ?? 'The hand is scored');
  const noun = handNoun(def) === 'board' ? 'Board' : 'Hand';
  const label = gameOver
    ? `${def.coop ? 'Sitting' : 'Match'} complete${hand ? ` in ${hand.handNumber} ${noun.toLowerCase()}${hand.handNumber === 1 ? '' : 's'}` : ''}`
    : def.coop ? '' : hand ? `${noun} ${hand.handNumber}` : 'Hand complete';
  // The score sheet's lines: a partnership a line where the sides are pairs, otherwise a player a line.
  const lines: readonly (readonly SeatIndex[])[] = def.partnerships ?? seats.map((s) => [s]);
  const ours = (side: readonly SeatIndex[]): boolean => side.includes(viewerSeat);
  const names = lines.map((side) => side.map((s) => playerNames[s]).join(' & '));
  const race = hasRace(def, match);
  // A board scored against other tables (Duplicate Bridge) is one comparison: what one side gained on the
  // field the other lost. The engine keeps each side's gains apart; the sheet says how the sides stand,
  // "+0.2" and "−5.7", not "0.2" against "5.9" (which read as points the other pair had made).
  const net = def.referenceTable !== undefined && lines.length === 2;
  const standing = (v: readonly number[]): readonly number[] => (net ? [v[0]! - v[1]!, v[1]! - v[0]!] : v);
  useEffect(() => {
    // The end of a match is rung in, or out: a co-operative sitting has no winner among the seats and is left quiet.
    if (gameOver && sound && winnerSeats != null && winnerSeats.length > 0) void import('../data/sounds.js').then((m) => m.play(won ? 'won' : 'lost'));
  }, [gameOver, won, sound, winnerSeats]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-1.5 sm:p-4"
      style={{ background: 'var(--t-modal-backdrop)' }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={gameOver ? 'Match complete' : 'Hand complete'}
        className="t-sum w-full overflow-y-auto rounded-lg p-4 sm:p-6"
        style={{
          maxWidth: 720,
          maxHeight: 'calc(100dvh - 0.75rem)',
          background: 'var(--t-modal-bg)',
          border: '1px solid var(--t-gold)',
          boxShadow: '0 0 60px rgba(201,169,97,0.2)',
        }}
      >
       <div ref={fitRef}>
        {/* One row on a wide screen: what happened (the heading), then the hand's turning point beside it. */}
        <div
          className="mb-2 flex flex-wrap items-end gap-x-6 gap-y-1 border-b pb-2"
          style={{ borderColor: 'var(--t-border-mid)' }}
        >
          <div>
            {/* (A co-operative lot's heading names the lot: the count of deals says nothing beside it.) */}
            {label !== '' && <div className={`text-sm font-semibold${gameOver ? '' : ' t-sum-label'}`} style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}>
              {label}
            </div>}
            <div
              className={gameOver ? 't-sum-head text-3xl leading-tight' : 't-sum-head t-sum-story'}
              style={{
                color: gameOver ? (won ? 'var(--t-gold-bright)' : 'var(--t-text)') : 'var(--t-gold-bright)',
                fontFamily: gameOver ? 'Cormorant Garamond, serif' : 'Outfit, sans-serif',
                ...(gameOver ? { fontStyle: 'italic' } : { fontWeight: 600 }),
              }}
            >
              {heading}
            </div>
          </div>
          {gameOver && (story !== null || record !== null || lastWord !== null) && (
            <p className="m-0 min-w-0 flex-1 basis-80 text-base leading-snug sm:text-lg sm:leading-snug" style={{ color: 'var(--t-text)', fontFamily: 'Outfit, sans-serif' }}>
              {story}
              {record !== null && <span className="block" style={{ color: 'var(--t-text-2)' }}>Your record at {def.name}: {record}.{rivalry !== null && ` ${rivalry}`}</span>}
              {/* A regular's last word arrives a moment after the result: it takes its own line and is announced when it lands. */}
              <span className="block" aria-live="polite">
                {lastWord !== null && (
                  <>
                    <span style={{ color: 'var(--t-text-2)' }}>{lastWord.name}: </span>
                    <span style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic' }}>“{lastWord.text}”</span>
                  </>
                )}
              </span>
            </p>
          )}
        </div>

        <div className="t-sum-cols">
          <div className="t-sum-main">
            {lesson && (
              <p className="m-0 text-base leading-snug font-semibold" style={{ color: 'var(--t-text)', fontFamily: 'Outfit, sans-serif' }}>
                {LESSONS[gameId].scoring}
              </p>
            )}
            {/* A co-operative lot has no score to set seat against seat: its orders, each met or missed. */}
            {def.coop && hand && (
              <Suspense fallback={null}>
                <OrdersBoard def={def} hand={hand} playerNames={playerNames} viewerSeat={viewerSeat} bare sitting={{ cleared: lots, target: match.targetScore, attempt: 1 }} />
              </Suspense>
            )}
            {/* The score first: a player a line (the sheet), or a partnership a line (the race bars). */}
            {!def.coop && <Sheet seatCount={lines.length} {...(race ? { label: `Race to ${match.targetScore}` } : {})}>
              <NameColumn
                names={names}
                mine={lines.map(ours)}
                {...(gameId === 'pinochle' ? { subs: pinochleWhy(result) } : gameId === 'rook' ? { subs: rookWhy(result) } : {})}
              />
              {gameId === 'sloppySeconds' && <SuitsBreakdown result={result} />}
              {(gameId === 'ohHell' || gameId === 'contractWhist') && <BidTookRows result={result} seats={seats} />}
              {(gameId === 'wizard' || gameId === 'romanianWhist') && <BidTookDiffRows result={result} seats={seats} />}
              {gameId === 'underTheRose' && <RoseRows result={result} seats={seats} />}
              {gameId === 'hearts' && <HeartsBreakdown result={result} seats={seats} />}
              {gameId === 'blackMaria' && <BlackMariaBreakdown result={result} seats={seats} />}
              {gameId === 'ninetyNine' && <NinetyNineBreakdown result={result} seats={seats} />}
              {gameId === 'spades' && <SpadesColumns result={result} match={match} />}
              {gameId === 'pinochle' && <PinochleColumns result={result} />}
              <ScoreColumns
                names={names}
                gains={standing(lines.map((side) => handRow(gameId, result, match)[side[0]!]!))}
                totals={standing(lines.map((side) => match.cumulativeScores[side[0]!]!))}
                signed={net}
                noun={noun.toLowerCase()}
                mine={lines.map(ours)}
                target={race ? match.targetScore : null}
                lowScoreWins={def.lowScoreWins === true}
              />
            </Sheet>}
            {gameId === 'underTheRose' && hand?.challenges && <RoseCalls calls={hand.challenges} playerNames={playerNames} />}
            {gameId === 'hearts' && <HeartsMoonNote result={result} match={match} playerNames={playerNames} seats={seats} />}
            {gameId === 'blackMaria' && <BlackMariaMoonNote result={result} seats={seats} playerNames={playerNames} />}
            {gameId === 'spades' && <SpadesBreakdown result={result} playerNames={playerNames} />}
            {(gameId === 'bridge' || gameId === 'bridgeImps') && (
              <Suspense fallback={null}>
                <BridgeBreakdown result={result} playerNames={playerNames} viewerSeat={viewerSeat} />
              </Suspense>
            )}
            {gameId === 'fiveHundred' && <FiveHundredBreakdown result={result} match={match} playerNames={playerNames} />}
            {gameId === 'pitch' && <PitchBreakdown result={result} playerNames={playerNames} />}
            {gameId === 'bidWhist' && <BidWhistBreakdown result={result} playerNames={playerNames} />}
            {gameId === 'pinochle' && <PinochleBreakdown result={result} playerNames={playerNames} />}
            {gameId === 'rook' && <RookBreakdown result={result} playerNames={playerNames} />}
            {gameId === 'skat' && (
              <Suspense fallback={null}>
                <SkatBreakdown result={result} playerNames={playerNames} viewerSeat={viewerSeat} />
              </Suspense>
            )}
          </div>
          {/* The hand trick by trick: under the score, or under the hands when the score's column is the long one (`data-fit`). */}
          <div className="t-sum-chart">
            {/* A match scored in IMPs ends on its scorecard, every board a line: where the IMPs went. It takes the
                place of the last board's trick chart, which says less about the match. */}
            {gameOver && boards !== undefined && def.referenceTable !== undefined ? (
              <Suspense fallback={null}>
                <ImpScorecard boards={boards} viewerSeat={viewerSeat} />
              </Suspense>
            ) : def.coop ? null : (
              // (A co-operative lot is its orders, each met or missed: who took how many tricks is not its story.)
              <TrickChart def={def} playerNames={playerNames} seats={seats} viewerSeat={viewerSeat} {...(hand ? { hand } : {})} />
            )}
            {/* The figures above follow the table's rules: a table that plays other than the game's own says which. */}
            {def.houseRules?.some((r) => match.houseRules?.[r.id] === !r.default) && (
              <p className="m-0 text-sm" style={{ color: 'var(--t-text-muted)' }}>
                House rules: {def.houseRules.filter((r) => match.houseRules?.[r.id] === !r.default).map((r) => r.label).join(' · ')}
              </p>
            )}
          </div>
          {hand !== undefined && <HandRecap hand={hand} playerNames={playerNames} viewerSeat={viewerSeat} players={seats.length as 3 | 4 | 5 | 6} {...(gameId === 'pitch' ? { declarerWord: 'pitcher' } : gameId === 'bidWhist' || gameId === 'pinochle' || gameId === 'rook' ? { declarerWord: 'bidder' } : {})} nest={gameId === 'rook'} />}
        </div>

        {/* The way on stays in reach when a long summary scrolls; the playtest thumbs wait quietly beside it. */}
        <div className="t-sum-go mt-3 flex flex-wrap items-center gap-2 pt-3 sm:sticky" style={{ bottom: '-1.5rem', background: 'var(--t-modal-bg)' }}>
          {feedback !== undefined && beta !== null && (
            <Suspense fallback={null}>
              <BetaPrompt
                key={`${feedback.context.kind}:${feedback.context.hand ?? ''}`}
                program={beta}
                endpoint={feedback.endpoint}
                context={{ ...feedback.context, options: { ...feedback.context.options, rules: betaRules(beta, hand?.houseRules ?? match.houseRules) } }}
                gameOver={gameOver}
              />
            </Suspense>
          )}
          {feedback !== undefined && beta === null && (
            <FeedbackPrompt
              // A fresh prompt (and entry) per hand, even if the modal stays mounted.
              key={`${feedback.context.kind}:${feedback.context.hand ?? ''}`}
              endpoint={feedback.endpoint}
              context={feedback.context}
              question={gameOver ? 'How was that game?' : 'How was that hand?'}
            />
          )}
          {onReplay && (
            <button
              type="button"
              onClick={onReplay}
              className="t-hover-outline rounded-md border px-4 py-2 text-base font-semibold uppercase tracking-widest transition-colors flex-1"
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
            className="t-hover-fill rounded-md border px-4 py-2 text-base font-bold uppercase tracking-widest transition-colors flex-2"
            style={{
              background: 'transparent',
              color: 'var(--t-gold-bright)',
              borderColor: 'var(--t-gold)',
              fontFamily: 'Outfit, sans-serif',
              letterSpacing: '0.08em',
            }}
          >
            {continueLabel ?? (def.coop ? (gameOver ? 'New sitting' : hand?.coop?.result === 'lost' ? 'Deal it again' : 'Next lot') : gameOver ? 'New match' : 'Next hand')}
          </button>
        </div>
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
  const tied = winnerSeats.map((s) => names[s]);
  return `${tied.slice(0, -1).join(', ')} and ${tied[tied.length - 1]} tie`;
}
