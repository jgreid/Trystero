// A Bridge field's results for display (Duplicate Bridge (IMPs) and the daily board):
// the tables that reached the same contract and result are counted once, best
// result for the viewer's side first, the way a traveller reads.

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
