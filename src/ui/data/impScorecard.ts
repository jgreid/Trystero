// The match scorecard of a Bridge match scored in IMPs (Duplicate Bridge
// (IMPs)): a line a board, read from the viewer's side, the way a player's
// own card is kept at a duplicate: the board and who was vulnerable, the
// contract and how it went, the score in points, the IMPs it made against
// the field and the running total. Pure: built from the hand log's scored
// breakdowns (`bridgeTeamsScoring` writes them).

import type { SeatIndex } from '../../core/types.js';
import { vulnerabilityForBoard } from '../../modules/scoring.js';

/** What the card needs of a finished board (the hand log keeps it). */
export interface ScoredBoard {
  readonly handNumber: number;
  /** The scored hand's per-seat breakdown. */
  readonly breakdown?: readonly unknown[];
}

export interface ScorecardLine {
  readonly board: number;
  /** Who was vulnerable, from the viewer's side. */
  readonly vul: 'none' | 'you' | 'them' | 'both';
  /** "2♥ by N", or "Passed out". */
  readonly contract: string;
  /** "made", "made +1", "down 3"; empty for a passed-out board. */
  readonly result: string;
  /** The viewer's side's score in points. */
  readonly score: number;
  /** The board's IMPs for the viewer's side, signed. */
  readonly imps: number;
  /** The viewer's side's standing after the board. */
  readonly total: number;
}

interface Fields {
  readonly role?: string;
  readonly contract?: string;
  readonly made?: boolean;
  readonly overtricks?: number;
  readonly undertricks?: number;
  readonly imps?: number;
  readonly tableResult?: number;
  readonly comparedWith?: string;
}

const SEAT_LETTER = ['S', 'W', 'N', 'E'] as const;

/** Whether the log holds boards scored against other tables (and so a scorecard to show). */
export const hasScorecard = (boards: readonly ScoredBoard[]): boolean =>
  boards.some((b) => ['field', 'table'].includes((b.breakdown?.[0] as Fields | undefined)?.comparedWith ?? ''));

export function scorecard(boards: readonly ScoredBoard[], viewerSeat: SeatIndex): ScorecardLine[] {
  let total = 0;
  const lines: ScorecardLine[] = [];
  for (const b of boards) {
    const bd = (b.breakdown ?? []) as readonly (Fields | undefined)[];
    const mine = bd[viewerSeat];
    const theirs = bd[(viewerSeat + 1) % 4];
    if (mine === undefined) continue;
    const imps = (mine.imps ?? 0) - (theirs?.imps ?? 0);
    total = Math.round((total + imps) * 10) / 10;
    const declarer = bd.findIndex((x) => x?.role === 'declarer');
    const d = declarer >= 0 ? bd[declarer]! : null;
    const v = vulnerabilityForBoard(b.handNumber);
    const [we, they] = viewerSeat % 2 === 0 ? [v.ns, v.ew] : [v.ew, v.ns];
    lines.push({
      board: b.handNumber,
      vul: we && they ? 'both' : we ? 'you' : they ? 'them' : 'none',
      contract: d === null ? 'Passed out' : `${d.contract ?? ''} by ${SEAT_LETTER[declarer]}`,
      result: d === null ? '' : d.made === true ? ((d.overtricks ?? 0) > 0 ? `made +${d.overtricks}` : 'made') : `down ${d.undertricks ?? 0}`,
      score: mine.tableResult ?? 0,
      imps,
      total,
    });
  }
  return lines;
}
