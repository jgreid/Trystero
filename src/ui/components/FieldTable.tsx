// The field sheet: a Bridge board's result against every other table that
// played the same cards (Duplicate Bridge (IMPs) and the daily board). One
// line a result, the best for the viewer first, the viewer's own line among
// them where its score falls: how many tables, the score, and the IMPs that
// comparison makes. The foot is their average, the board's figure, so the
// sheet shows the sum it came from (2026-12-15: "+0.2 IMPs" under a contract
// that went three down read as a mistake with nothing to check it against).

import type { ReactNode } from 'react';
import { fieldSheet, resultOnly, signedFigure, type FieldRow } from '../data/fieldResults.js';
import '../styles/field.css';

interface FieldTableProps {
  /** The viewer's own result in the field's words ("2♥ by N, 5 tricks"). */
  readonly played: string;
  /** The viewer's side's score on the board, in points. */
  readonly score: number;
  /** Every other table, from the viewer's side. */
  readonly field: readonly FieldRow[];
  /** Draws a result's label (the summary colours its suit). */
  readonly renderLabel?: (label: string) => ReactNode;
  /** The line under the sheet that says what an IMP is; the daily card says it elsewhere. */
  readonly how?: boolean;
}

export function FieldTable({ played, score, field, renderLabel = (l) => l, how = true }: FieldTableProps) {
  const sheet = fieldSheet(score, field);
  const row = (r: (typeof sheet.rows)[number]) => (
    <tr key={r.label}>
      <th scope="row">{renderLabel(resultOnly(r.label))}</th>
      <td>{r.count}</td>
      <td>{signedFigure(r.result)}</td>
      <td>{signedFigure(r.imps)}</td>
    </tr>
  );
  return (
    <>
      <table className="t-field" aria-label="Your result against the field">
        <thead>
          <tr>
            <th scope="col">Result</th>
            <th scope="col">Tables</th>
            <th scope="col">Score</th>
            <th scope="col">IMPs</th>
          </tr>
        </thead>
        <tbody>
          {sheet.rows.slice(0, sheet.above).map(row)}
          <tr className="t-field-you">
            <th scope="row">{renderLabel(played)}</th>
            <td>you</td>
            <td>{signedFigure(score)}</td>
            <td />
          </tr>
          {sheet.rows.slice(sheet.above).map(row)}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" colSpan={3}>Your board: average of {sheet.tables} tables</th>
            <td>{signedFigure(sheet.imps)}</td>
          </tr>
        </tfoot>
      </table>
      {how && (
        <p className="t-field-how">
          IMPs: your score less theirs, on the IMP scale (50 points = 2, 500 = 11).
        </p>
      )}
    </>
  );
}
