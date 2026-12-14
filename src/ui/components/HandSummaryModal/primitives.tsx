// Shared row primitives + tiny readers used by the score breakdowns.
//
// `Row` renders a labeled 5-column grid (label, four seat cells); each cell
// is either a plain string or `{text, color}` for per-cell tinting (used
// when "took = bid" should show gold and a miss should show red).
//
// `ScoreRow` is the same grid but with numeric values and a "big total"
// rendering toggle for the match-cumulative row.

import type { HandScoreResult, SeatIndex } from '../../../core/types.js';
import { formatScore } from '../../data/formatScore.js';

/** The usual table. A breakdown at a table of another size is handed its seats. */
export const SEATS: readonly SeatIndex[] = [0, 1, 2, 3];
const FOUR = SEATS;

/** A three-seat table (Ninety-Nine) draws four columns, not five: one label, three seats. */
const columns = (seatCount: number) =>
  seatCount === 4 ? undefined : { gridTemplateColumns: `repeat(${seatCount + 1}, minmax(0, 1fr))` };

/** `sub`: a word under the figure (Ninety-Nine's "declared"), small, so it fits a seat's column. */
export type CellValue = string | { text: string; color?: string; sub?: string };

export function Row({
  label,
  values,
  bold = false,
  small = false,
}: {
  readonly label: string;
  readonly values: readonly CellValue[];
  readonly bold?: boolean;
  readonly small?: boolean;
}) {
  return (
    <div className="grid grid-cols-5 items-center gap-2 py-0.5" style={columns(values.length)}>
      <div
        className="text-xs uppercase tracking-widest"
        style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}
      >
        {label}
      </div>
      {values.map((v, i) => {
        const text = typeof v === 'string' ? v : v.text;
        const color = typeof v === 'string' ? 'var(--t-text-3)' : (v.color ?? 'var(--t-text-3)');
        const sub = typeof v === 'string' ? undefined : v.sub;
        return (
          <div
            key={i}
            className="text-center"
            style={{
              fontFamily: 'JetBrains Mono, monospace',
              fontSize: small ? '1rem' : '1.15rem',
              color,
              fontWeight: bold ? 700 : 500,
            }}
          >
            {text}
            {sub !== undefined && (
              <span className="block text-xs font-normal leading-none" style={{ fontFamily: 'Outfit, sans-serif', color: 'var(--t-text-muted)' }}>
                {sub}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function ScoreRow({
  label,
  values,
  highlight = false,
  big = false,
}: {
  readonly label: string;
  readonly values: readonly number[];
  readonly highlight?: boolean;
  readonly big?: boolean;
}) {
  return (
    <div
      className="grid grid-cols-5 items-center gap-2 py-0.5"
      style={highlight ? { borderTop: '1px dashed var(--t-border-soft)', ...columns(values.length) } : columns(values.length)}
    >
      <div
        className="text-xs font-semibold uppercase tracking-widest"
        style={{
          color: 'var(--t-text-muted)',
          fontFamily: 'Outfit, sans-serif',
          letterSpacing: '0.08em',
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
            // Five or six columns: the match figures step down so three digits stand clear of their neighbours.
            fontSize: big ? (values.length > 4 ? '1.35rem' : '1.85rem') : '1.15rem',
            fontWeight: big ? 600 : highlight ? 700 : 500,
            color: big || highlight ? 'var(--t-gold-bright)' : 'var(--t-text)',
            lineHeight: big ? 1.05 : undefined,
          }}
        >
          {formatScore(v)}
        </div>
      ))}
    </div>
  );
}

export function SeatHeader({
  playerNames,
  seats = FOUR,
}: {
  readonly playerNames: readonly [string, string, string, string];
  /** The seats at the table; Ninety-Nine's empty chair (seat 3) is left out. */
  readonly seats?: readonly SeatIndex[];
}) {
  return (
    <div
      className={`mb-1 t-sum-all grid grid-cols-5 items-end gap-1 border-b pb-1 font-semibold leading-tight ${seats.length > 4 ? 'text-xs' : 'text-sm'}`}
      style={{
        color: 'var(--t-text-muted)',
        fontFamily: 'Outfit, sans-serif',
        borderColor: 'var(--t-border-soft)',
        ...columns(seats.length),
      }}
    >
      <div></div>
      {seats.map((s) => (
        <div
          key={s}
          className="t-sum-name min-w-0 text-center"
          // A long name is set smaller, never broken: the column is the measure (a container), and the name's
          // size is the one at which its letters, about 0.7 em each at their widest (a name of wide letters ran 2 px over at 0.62), fit it. Counting letters alone broke
          // "Omnopon" and "Dnubietna" mid-word in a phone's narrow columns.
          style={{ color: playerNames[s] === 'You' ? 'var(--t-gold-bright)' : 'var(--t-text-3)', containerType: 'inline-size' }}
        >
          <span style={{ whiteSpace: 'nowrap', fontSize: `min(1em, 100cqw / ${(playerNames[s].length * 0.7).toFixed(2)})` }}>{playerNames[s]}</span>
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
