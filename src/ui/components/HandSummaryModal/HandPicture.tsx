// The hand as a picture, above the numbers of the summary:
//  - a ribbon of the hand's tricks, one square a trick in the order played,
//    filled for the ones the viewer (or the viewer's side) won, so the run of
//    play reads at a glance ("we took the first four, then they ran the rest");
//  - a race bar for each side (each player without partnerships): how far the
//    match score is to the target, with this hand's gain drawn brighter. In a low-score-wins game the bar fills toward the limit.
// Nothing here reads a game id: partnerships, the target and the direction of
// the score come from the GameDef and the match.

import type { GameDef, HandScoreResult, HandState, MatchState, SeatIndex } from '../../../core/types.js';
import { formatScore } from '../../data/formatScore.js';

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
          {sides.map((side) => {
            const seat = side[0]!;
            const total = match.cumulativeScores[seat] ?? 0;
            const gain = result.handScores[seat] ?? 0;
            const pct = (n: number) => Math.max(0, Math.min(100, (n / target) * 100));
            const from = pct(Math.min(total, total - gain));
            const to = pct(Math.max(total, total - gain));
            const ours = mine(seat);
            const tone = ours ? 'var(--t-gold-bright)' : 'var(--t-text-2)';
            return (
              <div key={seat}>
                <div className="flex items-baseline justify-between gap-3 text-sm" style={{ color: tone }}>
                  <span className="truncate font-semibold">{side.map((s) => playerNames[s]).join(' & ')}</span>
                  <span className="whitespace-nowrap">
                    {/* This hand's gain is the bright end of the bar, and a figure in the "hand" row below. */}
                    <strong className="text-xl">{formatScore(total)}</strong>
                    <span style={{ color: 'var(--t-text-muted)' }}> / {target}</span>
                  </span>
                </div>
                <div className="relative mt-0.5 h-3 overflow-hidden rounded-full" style={{ background: 'var(--t-border-soft)' }}>
                  <span className="absolute inset-y-0 left-0" style={{ width: `${from}%`, background: ours ? 'var(--t-gold)' : 'var(--t-text-muted)', opacity: 0.55 }} />
                  <span
                    className="t-race-gain absolute inset-y-0"
                    style={{ left: `${from}%`, width: `${to - from}%`, background: gain < 0 ? 'var(--t-red)' : ours ? 'var(--t-gold-bright)' : 'var(--t-text-2)' }}
                  />
                </div>
              </div>
            );
          })}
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
