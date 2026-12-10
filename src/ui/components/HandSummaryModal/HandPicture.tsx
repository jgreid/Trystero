// The hand as a picture, above the numbers of the summary:
//  - a ribbon of the hand's tricks, one square a trick in the order played,
//    filled for the ones the viewer (or the viewer's side) won, so the run of
//    play reads at a glance ("we took the first four, then they ran the rest");
//  - a race bar for each side (each player without partnerships): how far the
//    match score is to the target, with this hand's gain drawn brighter and
//    the sum written out beside the total ("-140 + 140 = 0"). A side below
//    nothing stretches the scale below it. In a low-score-wins game the bar fills toward the limit.
// Nothing here reads a game id: partnerships, the target and the direction of
// the score come from the GameDef and the match.

import type { GameDef, HandScoreResult, HandState, MatchState, SeatIndex } from '../../../core/types.js';
import { formatScore } from '../../data/formatScore.js';
import { handRow } from './handRow.js';

interface HandPictureProps {
  readonly def: GameDef;
  readonly result: HandScoreResult;
  readonly match: MatchState;
  readonly playerNames: readonly [string, string, string, string];
  readonly seats: readonly SeatIndex[];
  readonly viewerSeat: SeatIndex;
  readonly hand?: HandState;
}

/** The match is a race to a score, so the picture draws it (and the summary's "match" row stands down). */
export function hasRace(def: GameDef, match: MatchState): boolean {
  return def.matchLength !== 'hands' && match.targetScore > 0;
}

export function HandPicture({ def, result, match, playerNames, seats, viewerSeat, hand }: HandPictureProps) {
  const sides: readonly (readonly SeatIndex[])[] = def.partnerships ?? seats.map((s) => [s]);
  const mine = (s: SeatIndex) => sides.some((side) => side.includes(s) && side.includes(viewerSeat));
  const target = hasRace(def, match) ? match.targetScore : null;
  const tricks = hand?.completedTricks ?? [];
  const won = tricks.filter((t) => mine(t.winner)).length;
  // Each side's total, what this hand added to it (as it was added: see handRow) and where it stood before.
  const added = handRow(def.id, result, match);
  const scores = sides.map((side) => {
    const total = match.cumulativeScores[side[0]!] ?? 0;
    const gain = added[side[0]!] ?? 0;
    return { total, gain, before: total - gain };
  });
  // A side below nothing: the bars' scale starts below it too, in fifths of the target, and marks where nothing is.
  const lowest = Math.min(0, ...scores.flatMap((s) => [s.total, s.before]));
  const step = (target ?? 0) / 5;
  const lo = lowest < 0 && step > 0 ? Math.floor(lowest / step) * step : 0;
  const pos = (n: number): number => (target === null ? 0 : Math.max(0, Math.min(100, ((n - lo) / (target - lo)) * 100)));
  return (
    <div className="t-hand-picture mb-5" style={{ fontFamily: 'Outfit, sans-serif' }}>
      {tricks.length > 0 && (
        <div className="mb-4" role="img" aria-label={`You${def.partnerships ? 'r side' : ''} won ${won} of ${tricks.length} tricks`}>
          <div className="mb-1 flex items-baseline justify-between text-sm" style={{ color: 'var(--t-text-2)' }}>
            <span>Trick by trick</span>
            <span>
              <strong className="text-xl" style={{ color: 'var(--t-gold-bright)' }}>{won}</strong> of {tricks.length}
            </span>
          </div>
          <div className="flex gap-1">
            {tricks.map((t, i) => (
              <span
                key={i}
                className="t-trick-pip flex h-7 min-w-0 flex-1 items-center justify-center rounded-sm text-xs font-semibold"
                title={`Trick ${i + 1}: ${playerNames[t.winner]}`}
                style={{
                  ...(mine(t.winner)
                    ? { background: 'var(--t-gold)', color: 'var(--t-bg)' }
                    : { border: '1px solid var(--t-border-mid)', color: 'var(--t-text-muted)' }),
                }}
              >
                {playerNames[t.winner].slice(0, 1)}
              </span>
            ))}
          </div>
        </div>
      )}
      {target !== null && (
        <div className="grid gap-2" role="group" aria-label={`Race to ${target}`}>
          {sides.map((side, i) => {
            const seat = side[0]!;
            const { total, gain, before } = scores[i]!;
            const from = pos(Math.min(total, before));
            const to = pos(Math.max(total, before));
            const ours = mine(seat);
            const tone = ours ? 'var(--t-gold-bright)' : 'var(--t-text-2)';
            const names = side.map((s) => playerNames[s]).join(' & ');
            return (
              <div key={seat}>
                <div className="flex items-baseline justify-between gap-3 text-sm" style={{ color: tone }}>
                  <span className="truncate font-semibold">{names}</span>
                  <span
                    className="whitespace-nowrap"
                    aria-label={`${names}: ${formatScore(before)} before, ${gain < 0 ? 'minus' : 'plus'} ${formatScore(Math.abs(gain))} this hand, now ${formatScore(total)} of ${target}`}
                  >
                    {/* The sum, said out: a total that moves by a whole bid (or back to nothing) reads as a mistake without it. */}
                    {gain !== 0 && (
                      <span className="t-race-sum" style={{ color: 'var(--t-text-muted)' }}>
                        {formatScore(before)} {gain < 0 ? '-' : '+'} {formatScore(Math.abs(gain))} ={' '}
                      </span>
                    )}
                    <strong className="text-xl">{formatScore(total)}</strong>
                    <span style={{ color: 'var(--t-text-muted)' }}> / {target}</span>
                  </span>
                </div>
                <div className="relative mt-0.5 h-3 overflow-hidden rounded-full" style={{ background: 'var(--t-border-soft)' }}>
                  {/* The score itself, measured from nothing: leftward once a side is below it. */}
                  <span
                    className="absolute inset-y-0"
                    style={{ left: `${pos(Math.min(0, total))}%`, width: `${pos(Math.max(0, total)) - pos(Math.min(0, total))}%`, background: total < 0 ? 'var(--t-red)' : ours ? 'var(--t-gold)' : 'var(--t-text-muted)', opacity: 0.55 }}
                  />
                  <span
                    className="t-race-gain absolute inset-y-0"
                    style={{ left: `${from}%`, width: `${to - from}%`, background: gain < 0 ? 'var(--t-red)' : ours ? 'var(--t-gold-bright)' : 'var(--t-text-2)' }}
                  />
                  {lo < 0 && <span className="absolute inset-y-0" style={{ left: `${pos(0)}%`, width: 2, background: 'var(--t-text)' }} />}
                </div>
              </div>
            );
          })}
          {lo < 0 && (
            <div className="t-race-axis relative h-4 text-xs" aria-hidden="true" style={{ color: 'var(--t-text-muted)' }}>
              <span className="absolute left-0">{formatScore(lo)}</span>
              <span className="absolute" style={{ left: `${pos(0)}%`, transform: 'translateX(-50%)' }}>0</span>
              <span className="absolute right-0">{target}</span>
            </div>
          )}
          {def.lowScoreWins && (
            <p className="m-0 text-xs" style={{ color: 'var(--t-text-muted)' }}>
              Low score wins: the game ends when a bar is full.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
