// The guided hand (4.0): a coach that, at each of the player's decisions,
// names the move it would make and says why, and a line over the table that
// says what this part of the hand is for. The move is the game's recommended
// bot's, asked where the bots think; the words are data/coach.ts and
// data/lessons.ts. Lazy: only a guided hand loads it.
//
// The player is never held to the advice: the hand and the pickers work as
// always, and the coach's button is one more way to make the move it names.

import { useEffect, useState } from 'react';
import type { BiddingAgreements, GameDef, HandState, Move, SeatIndex } from '../../core/types.js';
import { usesBiddingSystems } from '../../core/types.js';
import { legalizeBotMove } from '../../core/botMove.js';
import { advise, coachSeed, decisionSeat, trickStory, type Advice } from '../data/coach.js';
import { LESSONS } from '../data/lessons.js';
import type { GameId } from '../data/gameCatalog.js';
import { RECOMMENDED_BOT } from '../data/persistence.js';
import { useCallExplainer } from '../hooks/useCallExplainer.js';
import { Notice } from './AppShell.js';

interface CoachProps {
  readonly def: GameDef;
  readonly gameId: GameId;
  readonly hand: HandState;
  readonly viewerSeat: SeatIndex;
  readonly dealSeed: number | null;
  readonly playerNames: readonly string[];
  /** False while the table is held (a finished trick on show, a dialog open): the coach waits too. */
  readonly live: boolean;
  readonly agreements?: BiddingAgreements;
  readonly consult: (strategyId: string, seat: SeatIndex, rngState: number) => Promise<Move | null>;
  /** Make the coach's move. */
  readonly onMove: (move: Move) => void;
  /** The card the coach would play now (the hand marks it); null when it is not a card. */
  readonly onSuggest: (cardId: string | null) => void;
  readonly onEnd: () => void;
}

export function Coach({ def, gameId, hand, viewerSeat, dealSeed, playerNames, live, agreements, consult, onMove, onSuggest, onEnd }: CoachProps) {
  const lesson = LESSONS[gameId];
  const seat = live ? decisionSeat(def, hand, viewerSeat) : null;
  const [answer, setAnswer] = useState<{ readonly hand: HandState; readonly move: Move } | null>(null);
  useEffect(() => {
    if (seat === null) return;
    let on = true;
    void consult(RECOMMENDED_BOT[gameId], seat, coachSeed(dealSeed ?? hand.handNumber, hand)).then((raw) => {
      const move = raw === null ? null : legalizeBotMove(def, hand, seat, raw);
      if (on && move !== null) setAnswer({ hand, move });
    });
    return () => {
      on = false;
    };
  }, [consult, def, gameId, hand, seat, dealSeed]);

  const move = seat !== null && answer !== null && answer.hand === hand ? answer.move : null;
  const cardId = move?.kind === 'play' ? move.card.id : null;
  useEffect(() => {
    onSuggest(cardId);
    return () => onSuggest(null);
  }, [cardId, onSuggest]);

  // Bridge: what the call would tell partner, from the same explainer the auction uses.
  const describeCall = useCallExplainer(usesBiddingSystems(def));
  let advice: Advice | null = move !== null && seat !== null ? advise(def, hand, seat, move, lesson.aim) : null;
  if (advice !== null && advice.why === '' && move?.kind === 'call' && describeCall && hand.phase.kind === 'auction') {
    const calls = [...hand.phase.calls, { seat: move.seat, call: move.call }];
    advice = { ...advice, why: describeCall(calls, calls.length - 1, agreements, def.partnerships).text };
  }

  // Why the last trick went where it did, until the next one is under way.
  const fresh = hand.phase.kind === 'scoring' || (hand.phase.kind === 'playing' && hand.phase.trick.plays.length === 0);
  const last = fresh ? hand.completedTricks.at(-1) : undefined;
  const story = last ? trickStory(def, hand, last, viewerSeat, playerNames, lesson.aim) : '';

  // The way out of the lesson, small and to one side of whatever the coach is saying.
  const end = (
    <button type="button" onClick={onEnd} className="t-hover-text min-h-11 px-2 text-sm font-semibold underline underline-offset-4" style={{ color: 'var(--t-text-muted)' }}>
      End lesson
    </button>
  );
  const row = 't-coach flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-center';
  const words = 't-coach-why m-0 max-w-[62ch] text-base font-semibold';
  if (advice === null || move === null) {
    // Between decisions: why the last trick went where it did, or nothing to say.
    return (
      <div role="note" aria-label="Coach" className={row} style={{ fontFamily: 'Outfit, sans-serif' }}>
        <p className={words} style={{ color: 'var(--t-text)' }}>
          {seat !== null ? 'The coach is thinking…' : story}
        </p>
        {end}
      </div>
    );
  }
  return (
    <div role="note" aria-label="Coach" className={row} style={{ fontFamily: 'Outfit, sans-serif' }}>
      <p className={words} style={{ color: 'var(--t-text)' }}>
        {advice.why}
      </p>
      <button
        type="button"
        onClick={() => onMove(move)}
        className="t-coach-move t-hover-fill min-h-11 rounded-full px-5 text-base font-bold"
        style={{ background: 'var(--t-gold-bright)', color: 'var(--t-bg)' }}
      >
        {advice.act}
      </button>
      {end}
    </div>
  );
}

interface LessonBannerProps {
  readonly gameId: GameId;
  readonly hand: HandState;
  /** The player has not moved yet in the lesson: the game's aim comes first. */
  readonly opening: boolean;
  /** A phone: one thing at a time, so the aim is said alone and this part of the hand waits for the next decision. */
  readonly brief?: boolean;
}

/**
 * Over the table: the game's aim, then what this part of the hand is for.
 * The table shows it until the player's first move in that part and then
 * takes it away, so the words are there when they are news and the table has
 * its whole height the rest of the time.
 */
export function LessonBanner({ gameId, hand, opening, brief = false }: LessonBannerProps) {
  const lesson = LESSONS[gameId];
  const part = opening && brief ? '' : (lesson.at[hand.phase.kind] ?? '');
  if (!opening && part === '') return null;
  return (
    <Notice tone="gold">
      <span className="t-lesson min-w-0 flex-1 text-base" style={{ color: 'var(--t-text)', letterSpacing: 0 }}>
        {opening && <strong>{lesson.goal}{part && ' '}</strong>}
        {part}
      </span>
    </Notice>
  );
}

export { LESSON_DEALS, withLesson } from '../data/lessonDeals.js';
