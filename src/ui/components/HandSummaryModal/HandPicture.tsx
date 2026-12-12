// The hand as a picture, above the numbers of the summary:
//  - the hand as a race (`data/trickRace.ts`): each side's running count of
//    tricks (penalty points in Hearts) as a stepped line, a dashed line at the
//    number each side needed, a dot where the first side got there, and under
//    each trick the card that won it;
//  - a race bar for each side (each player without partnerships): how far the
//    match score is to the target, with this hand's gain drawn brighter and
//    the sum written out beside the total ("-140 + 140 = 0"). A side below
//    nothing stretches the scale below it. In a low-score-wins game the bar fills toward the limit.
// Nothing here reads a game id: partnerships, the target and the direction of
// the score come from the GameDef and the match.

import type { GameDef, HandScoreResult, HandState, MatchState, SeatIndex } from '../../../core/types.js';
import { formatScore } from '../../data/formatScore.js';
import { handRow } from './handRow.js';
import { trickRace } from '../../data/trickRace.js';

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
  const race = hand ? trickRace(def, hand, viewerSeat, seats) : null;
  const n = tricks.length;
  const tone = (ours: boolean): string => (ours ? 'var(--t-gold-bright)' : 'var(--t-text-2)');
  const pct = (count: number): number => (race ? (1 - count / race.max) * 100 : 0);
  // Two sides: both needs are drawn. A line a player: only the viewer's, or the chart is all dashes.
  const needs = (race?.lines ?? []).filter((l) => l.need !== null && (race!.lines.length === 2 || l.mine));
  const sameNeed = needs.length === 2 && needs[0]!.need === needs[1]!.need;
  // The side that reached its number first: that trick decided the hand.
  const decided = needs.filter((l) => l.reachedAt !== null).sort((a, b) => a.reachedAt! - b.reachedAt!)[0];
  // Each line's last figure at its right end, kept a line apart where two end close together.
  const ends = (race?.lines ?? [])
    .map((l, k) => ({ k, mine: l.mine, final: l.counts[l.counts.length - 1] ?? 0, name: l.mine ? (def.partnerships ? 'yours' : 'you') : race!.lines.length === 2 ? 'theirs' : playerNames[l.seats[0]!], top: '' }))
    .sort((a, b) => b.final - a.final);
  // A line of type apart whatever the chart's height, and never below its foot.
  ends.forEach((e, i) => {
    const at = i === 0 ? `${pct(e.final)}%` : `max(${pct(e.final)}%, calc(${ends[i - 1]!.top} + 1.15em))`;
    e.top = `min(${at}, calc(100% - ${(ends.length - 1 - i) * 1.15}em))`;
  });
  return (
    <div className="t-sum-pic mb-4" style={{ fontFamily: 'Outfit, sans-serif' }}>
      {race !== null && (
        <div className="mb-3" role="img" aria-label={`You${def.partnerships ? 'r side' : ''} won ${won} of ${tricks.length} tricks`}>
          <div className="mb-1 flex items-baseline justify-between text-sm" style={{ color: 'var(--t-text-2)' }}>
            <span>{race.unit === 'points' ? 'Points taken, trick by trick' : 'Trick by trick'}</span>
            {/* A phone's chart is too short to letter its dashed lines (a label sat on the line beside it): the needs are said here. */}
            {needs.length > 0 && (
              <span className="t-phone-only text-xs">
                {sameNeed ? `each side needs ${needs[0]!.need}` : needs.map((l) => `${l.mine ? 'you need' : 'they need'} ${l.need}`).join(' · ')}
              </span>
            )}
          </div>
          <div className="mt-4 flex">
            <div className="min-w-0 flex-1">
            <div className="relative" style={{ height: 'var(--t-chart-h, 6.5rem)' }}>
              <svg className="absolute inset-0 h-full w-full overflow-visible" viewBox={`0 0 ${n} ${race.max}`} preserveAspectRatio="none" aria-hidden="true">
                <line x1={0} x2={n} y1={race.max} y2={race.max} stroke="var(--t-border-mid)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
                {needs.map((l, k) => (
                  <line key={`n${k}`} x1={0} x2={n} y1={race.max - l.need!} y2={race.max - l.need!} stroke={sameNeed ? 'var(--t-text-2)' : tone(l.mine)} strokeWidth={1} strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
                ))}
                {race.lines.map((l, k) => (
                  <path
                    key={k}
                    d={`M0,${race.max}${l.counts.map((c, t) => ` H${t + 0.5} V${race.max - c}`).join('')} H${n}`}
                    fill="none"
                    stroke={tone(l.mine)}
                    strokeWidth={l.mine ? 3 : 1.5}
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
              </svg>
              {(sameNeed ? needs.slice(0, 1) : needs).map((l, k, all) => (
                // Two needs: the higher is written over its line and the lower under its own, so near neighbours never share a line of type.
                <span key={k} className="t-hide-phone absolute left-0 text-xs leading-none" style={{ top: all.length === 2 && l.need! < all[1 - k]!.need! ? `calc(${pct(l.need!)}% + 0.25em)` : `calc(${pct(l.need!)}% - 1.1em)`, color: sameNeed ? 'var(--t-text-2)' : tone(l.mine) }}>
                  {sameNeed ? 'each side needs' : l.mine ? 'you need' : 'they need'} {l.need}
                </span>
              ))}
              {decided && (
                <span
                  className="absolute h-3 w-3 rounded-full"
                  title={`Trick ${decided.reachedAt}`}
                  style={{ left: `calc(${((decided.reachedAt! - 0.5) / n) * 100}% - 0.375rem)`, top: `calc(${pct(decided.need!)}% - 0.375rem)`, background: tone(decided.mine), boxShadow: '0 0 0 3px var(--t-modal-bg)' }}
                />
              )}
            </div>
            <div className="mt-1 flex gap-1">
            {race.tricks.map((t, i) => (
              <span
                key={i}
                className="t-trick-pip flex min-w-0 flex-1 flex-col items-center whitespace-nowrap text-xs font-semibold leading-none sm:flex-row sm:justify-center"
                title={`Trick ${i + 1}: ${playerNames[t.winner]}`}
                style={{ color: t.mine ? 'var(--t-gold-bright)' : 'var(--t-text-muted)', ...(decided?.reachedAt === i + 1 ? { boxShadow: `inset 0 -2px 0 ${tone(decided.mine)}` } : {}) }}
              >
                {/* Rank over suit on a phone, where thirteen tricks share the width. */}
                <span>{t.card.slice(0, -1)}</span>
                <span>{t.card.slice(-1)}</span>
              </span>
            ))}
            </div>
            </div>
            {/* The labels' column is as wide as its longest name: a name is never cut and never runs into what is beside it. */}
            <div className="relative shrink-0 text-sm" style={{ height: 'var(--t-chart-h, 6.5rem)', minWidth: '4rem' }}>
              {ends.map((e) => (
                <span key={`w${e.k}`} aria-hidden className="invisible block h-0 whitespace-nowrap pl-2">
                  <strong>{e.final}</strong> {e.name}
                </span>
              ))}
              {ends.map((e) => (
                <span key={e.k} className="absolute left-2 whitespace-nowrap leading-none" style={{ top: `calc(${e.top} - 0.5em)`, color: tone(e.mine) }}>
                  <strong>{e.final}</strong> {e.name}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
      {target !== null && (
        <div className="grid items-center gap-x-3 gap-y-1 text-sm" style={{ gridTemplateColumns: 'minmax(0, auto) minmax(2rem, 1fr) auto' }} role="group" aria-label={`Race to ${target}`}>
          {sides.map((side, i) => {
            const seat = side[0]!;
            const { total, gain, before } = scores[i]!;
            const from = pos(Math.min(total, before));
            const to = pos(Math.max(total, before));
            const ours = mine(seat);
            const tone = ours ? 'var(--t-gold-bright)' : 'var(--t-text-2)';
            const names = side.map((s) => playerNames[s]).join(' & ');
            return (
              // One line a side: the name, the bar, the sum.
              <div key={seat} className="contents" style={{ color: tone }}>
                  <span className="min-w-0 font-semibold leading-tight" style={{ maxWidth: '11rem' }}>{names}</span>
                <div className="relative h-3 overflow-hidden rounded-full" style={{ background: 'var(--t-border-soft)' }}>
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
                  <span
                    className="whitespace-nowrap text-right"
                    aria-label={`${names}: ${formatScore(before)} before, ${gain < 0 ? 'minus' : 'plus'} ${formatScore(Math.abs(gain))} this hand, now ${formatScore(total)} of ${target}`}
                  >
                    {/* The sum, said out: a total that moves by a whole bid (or back to nothing) reads as a mistake without it. */}
                    {gain !== 0 && (
                      <span className="t-race-sum" style={{ color: 'var(--t-text-muted)' }}>
                        {formatScore(before)} {gain < 0 ? '-' : '+'} {formatScore(Math.abs(gain))} ={' '}
                      </span>
                    )}
                    <strong className="text-lg">{formatScore(total)}</strong>
                    <span className="t-hide-phone" style={{ color: 'var(--t-text-muted)' }}> / {target}</span>
                  </span>
              </div>
            );
          })}
          {/* Where nothing is, and the target: a phone's short bar leaves the low end unlabelled, where its figure sat on the 0. */}
          {lo < 0 && (
            <div className="t-race-axis relative h-4 text-xs" aria-hidden="true" style={{ color: 'var(--t-text-muted)', gridColumn: 2 }}>
              <span className="t-hide-phone absolute left-0">{formatScore(lo)}</span>
              <span className="absolute" style={{ left: `${pos(0)}%`, transform: 'translateX(-50%)' }}>0</span>
              <span className="absolute right-0">{target}</span>
            </div>
          )}
          {def.lowScoreWins && (
            <p className="t-hide-phone col-span-full m-0 text-xs" style={{ color: 'var(--t-text-muted)' }}>
              Low score wins: the game ends when a bar is full.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
