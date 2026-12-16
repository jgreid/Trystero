// A Bridge field's results for display (Duplicate Bridge (IMPs) and the daily board):
// the tables that reached the same contract and result are counted once, best
// result for the viewer's side first, the way a traveller reads.

import { crossImps, impsFromDiff } from '../../modules/scoring.js';
import { formatScore } from './formatScore.js';

export interface FieldRow {
  readonly label: string;
  /** This table's result from the viewer's side, in raw points. */
  readonly result: number;
}

export interface FieldGroup extends FieldRow {
  readonly count: number;
}

/** "4♠ by S, 10 tricks, +620 N-S" ×4, then the next result down. */
export function groupFieldResults(rows: readonly FieldRow[]): FieldGroup[] {
  const groups = new Map<string, { label: string; result: number; count: number }>();
  for (const r of rows) {
    const g = groups.get(r.label);
    if (g) g.count++;
    else groups.set(r.label, { label: r.label, result: r.result, count: 1 });
  }
  return [...groups.values()].sort((a, b) => b.result - a.result);
}

/** A field label without its score ("4♠ by S, 10 tricks"): the sheet has a column for the score. */
export const resultOnly = (label: string): string => label.replace(/, [+−-]?\d+( N-S)?$/, '');

export interface FieldSheetRow extends FieldGroup {
  /** The viewer's IMPs against one table with this result, signed: their score less this one's on the IMP table. */
  readonly imps: number;
}

export interface FieldSheet {
  /** The field's results, the best for the viewer's side first. */
  readonly rows: readonly FieldSheetRow[];
  /** How many of `rows` scored more than the viewer: the viewer's own line goes after them. */
  readonly above: number;
  readonly tables: number;
  /** The board: the rows' IMPs averaged over every table, to a tenth (`crossImps`). */
  readonly imps: number;
}

/**
 * The traveller with the arithmetic on it: each result in the field, how many
 * tables reached it, and what the viewer's score (`mine`) wins or loses to
 * one such table. The board's IMPs are those averaged, so the sheet shows
 * where the figure came from, which a bare "+0.2 IMPs" cannot.
 */
export function fieldSheet(mine: number, field: readonly FieldRow[]): FieldSheet {
  const rows = groupFieldResults(field).map((g) => ({ ...g, imps: Math.sign(mine - g.result) * impsFromDiff(mine - g.result) }));
  return {
    rows,
    above: rows.filter((r) => r.result > mine).length,
    tables: field.length,
    imps: crossImps(mine, field.map((t) => t.result)),
  };
}

/** A score or an IMP figure with its sign: "+620", "−2", "0". */
export const signedFigure = (n: number): string => (n > 0 ? `+${formatScore(n)}` : n < 0 ? `−${formatScore(-n)}` : '0');
