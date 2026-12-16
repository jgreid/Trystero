// Shared row primitives + tiny readers used by the score breakdowns.
//
// The summary's figures are one score sheet (`Sheet`): a player a line, down
// the side, and a figure a column. A name in a column of names has room to be
// set whole and large at any table size (as the head of a narrow column it was
// shrunk to fit), and a line reads across as that player's hand: what they
// took, what it scored, where they stand.
//
// The sheet is a row of columns whose cells are all one height (summary.css
// `.t-tally`), so its lines run straight across. Each piece here is a column: `SeatHeader` the names, `Row` a figure for
// each seat under its label (a plain string, or `{text, color}` where "took =
// bid" is gold and a miss is red), `ScoreColumns` the bar to the target, the
// sum this hand made of the score and the total.

import type { ReactNode } from 'react';
import type { HandScoreResult, SeatIndex } from '../../../core/types.js';
import { formatScore } from '../../data/formatScore.js';
import { signedFigure } from '../../data/fieldResults.js';

/** The usual table. A breakdown at a table of another size is handed its seats. */
export const SEATS: readonly SeatIndex[] = [0, 1, 2, 3];

/** `sub`: a word under the figure (Ninety-Nine's "declared"), small. */
export type CellValue = string | { text: string; color?: string; sub?: string };

/** The score sheet: its children are columns (`SeatHeader`, `Row`, `ScoreColumns`), each a head and a cell a seat. */
export function Sheet({ seatCount, label = 'Scores', children }: { readonly seatCount: number; readonly label?: string; readonly children: ReactNode }) {
  return (
    <div className="t-tally" role="group" aria-label={label} data-seats={seatCount}>
      {children}
    </div>
  );
}

/** One column of the sheet: its label at the head, then a figure a seat. */
export function Row({
  label,
  values,
  bold = false,
  small = false,
}: {
  readonly label: ReactNode;
  readonly values: readonly CellValue[];
  readonly bold?: boolean;
  readonly small?: boolean;
}) {
  return (
    <div className="t-tally-col">
      <div className="t-tally-h">{label}</div>
      {values.map((v, i) => {
        const text = typeof v === 'string' ? v : v.text;
        const color = typeof v === 'string' ? undefined : v.color;
        const sub = typeof v === 'string' ? undefined : v.sub;
        return (
          <div key={i} className={`t-tally-c${small ? ' t-tally-sm' : ''}${text === '—' ? ' t-tally-none' : ''}`} style={{ ...(color !== undefined ? { color } : {}), ...(bold ? { fontWeight: 800 } : {}) }}>
            {text}
            {sub !== undefined && <span className="t-tally-sub">{sub}</span>}
          </div>
        );
      })}
    </div>
  );
}

/**
 * What the hand scored and where each line stands. In a race to a score: a bar from nothing to the
 * target with this hand's part of it drawn darker, then the sum written out ("37 + 10 =") and its
 * total, the largest figure on the sheet. The sum is said because a total that moves by a whole bid
 * (or back to nothing) reads as a mistake without it. The target is said once, at the head of the
 * bar, not after every total. A line below nothing stretches the scale below it, and the head marks
 * where nothing is. Where the match is a count of hands there is no bar: "hand", then "match".
 */
export function ScoreColumns({
  names,
  gains,
  totals,
  mine,
  target = null,
  lowScoreWins = false,
  signed = false,
  noun = 'hand',
}: {
  /** Who each line is, for the sum read aloud. */
  readonly names: readonly string[];
  readonly gains: readonly number[];
  readonly totals: readonly number[];
  /** Which lines are the viewer's (their bar and total are in the accent). */
  readonly mine: readonly boolean[];
  /** The score the match is a race to, or null where it is a count of hands. */
  readonly target?: number | null;
  readonly lowScoreWins?: boolean;
  /** The totals are a standing against something (IMPs against the field): written with their sign. */
  readonly signed?: boolean;
  /** What the match counts where it has no target: "hand", or "board". */
  readonly noun?: string;
}) {
  const scale = raceScale(target, totals.flatMap((t, i) => [t, t - (gains[i] ?? 0)]));
  const total = (label: string) => (
    <div className="t-tally-col">
      <div className="t-tally-h">{label}</div>
      {totals.map((t, i) => (
        <div key={i} className="t-tally-c t-tally-total" style={mine[i] ? { color: 'var(--t-gold-bright)' } : undefined}>
          {signed ? signedFigure(t) : formatScore(t)}
        </div>
      ))}
    </div>
  );
  if (target === null) {
    return (
      <>
        <div className="t-tally-col">
          <div className="t-tally-h">{noun}</div>
          {gains.map((g, i) => (
            <div key={i} className={`t-tally-c${g === 0 ? ' t-tally-none' : ''}`}>
              {signed ? signedFigure(g) : `${g > 0 ? '+' : ''}${formatScore(g)}`}
            </div>
          ))}
        </div>
        {total('match')}
      </>
    );
  }
  return (
    <>
      <div className="t-tally-col t-tally-grow">
        <div className={`t-tally-h t-tally-bar-h${scale.lo < 0 ? ' t-race-axis' : ''}`} aria-hidden="true">
          {/* Below nothing, the axis names one point, nothing itself, over the bars' black line. The scale's low end
              was printed too ("-100"), and in a bar this narrow the two stood on each other; the sums beside the bar
              carry the figures. Far to the right it would meet the target's label, and the line stands alone. */}
          <span />
          {scale.lo < 0 && scale.pos(0) <= 30 && <span className="absolute" style={{ left: `${scale.pos(0)}%`, transform: 'translateX(-50%)' }}>0</span>}
          <span>{lowScoreWins ? `out at ${target}` : `to ${target}`}</span>
        </div>
        {totals.map((t, i) => (
          <div key={i} className="t-tally-c t-tally-bar">
            <RaceBar total={t} gain={gains[i] ?? 0} scale={scale} ours={mine[i] === true} />
          </div>
        ))}
      </div>
      <div className="t-tally-col">
        <div className="t-tally-h" />
        {gains.map((g, i) => {
          const before = (totals[i] ?? 0) - g;
          return (
            <div
              key={i}
              className="t-tally-c t-race-sum"
              role="img"
              aria-label={`${names[i]}: ${formatScore(before)} before, ${g < 0 ? 'minus' : 'plus'} ${formatScore(Math.abs(g))} this hand, now ${formatScore(totals[i] ?? 0)} of ${target}`}
            >
              {g !== 0 && (
                <span>
                  <span className="t-race-was">{formatScore(before)} </span>
                  {g < 0 ? '-' : '+'} {formatScore(Math.abs(g))} =
                </span>
              )}
            </div>
          );
        })}
      </div>
      {total('score')}
    </>
  );
}

export interface RaceScale {
  readonly lo: number;
  readonly pos: (n: number) => number;
}

/** The bars' scale: nothing to the target, or from below nothing (in fifths of the target) once a side is there. */
export function raceScale(target: number | null, figures: readonly number[]): RaceScale {
  const lowest = Math.min(0, ...figures);
  const step = (target ?? 0) / 5;
  const lo = lowest < 0 && step > 0 ? Math.floor(lowest / step) * step : 0;
  return { lo, pos: (n) => (target === null ? 0 : Math.max(0, Math.min(100, ((n - lo) / (target - lo)) * 100))) };
}

/** One side's bar: the score measured from nothing (leftward once below it), this hand's part of it darker. */
export function RaceBar({ total, gain, scale, ours }: { readonly total: number; readonly gain: number; readonly scale: RaceScale; readonly ours: boolean }) {
  const { lo, pos } = scale;
  const before = total - gain;
  const from = pos(Math.min(total, before));
  const to = pos(Math.max(total, before));
  return (
    <div className="t-race-bar relative overflow-hidden" style={{ background: 'var(--t-border-soft)' }} aria-hidden="true">
      <span
        className="absolute inset-y-0"
        style={{ left: `${pos(Math.min(0, total))}%`, width: `${pos(Math.max(0, total)) - pos(Math.min(0, total))}%`, background: total < 0 ? 'var(--t-red)' : ours ? 'var(--t-gold)' : 'var(--t-text-muted)', opacity: 0.55 }}
      />
      <span className="t-race-gain absolute inset-y-0" style={{ left: `${from}%`, width: `${to - from}%`, background: gain < 0 ? 'var(--t-red)' : ours ? 'var(--t-gold-bright)' : 'var(--t-text-2)' }} />
      {lo < 0 && <span className="absolute inset-y-0" style={{ left: `${pos(0)}%`, width: 2, background: 'var(--t-text)' }} />}
    </div>
  );
}

/** The sheet's first column: who each line is (a player, or a partnership), whole and large, with a word under the name where the game has one. */
export function NameColumn({ names, mine, subs }: { readonly names: readonly string[]; readonly mine: readonly boolean[]; readonly subs?: readonly string[] }) {
  return (
    <div className="t-tally-col t-tally-names">
      <div className="t-tally-h" />
      {names.map((name, i) => (
        <div key={i} className="t-tally-c t-tally-name t-sum-name" style={mine[i] ? { color: 'var(--t-gold-bright)' } : undefined}>
          {name}
          {subs?.[i] !== undefined && subs[i] !== '' && <span className="t-tally-sub">{subs[i]}</span>}
        </div>
      ))}
    </div>
  );
}

export function readNumber(blob: Record<string, unknown> | undefined, key: string): number | null {
  if (!blob) return null;
  const v = blob[key];
  return typeof v === 'number' ? v : null;
}

export function readBool(blob: Record<string, unknown> | undefined, key: string): boolean {
  if (!blob) return false;
  return blob[key] === true;
}

export function hitColor(bid: number | null, took: number | null): string {
  if (bid === null || took === null) return 'var(--t-text-3)';
  if (bid === took) return 'var(--t-gold-bright)';
  return 'var(--t-red)';
}

// Re-export type so per-game breakdowns can import everything from one place.
export type { HandScoreResult };
